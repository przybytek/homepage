import * as path from 'node:path'
import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import * as acm from 'aws-cdk-lib/aws-certificatemanager'
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as events from 'aws-cdk-lib/aws-events'
import * as eventTargets from 'aws-cdk-lib/aws-events-targets'
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as route53 from 'aws-cdk-lib/aws-route53'
import * as targets from 'aws-cdk-lib/aws-route53-targets'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment'
import * as ses from 'aws-cdk-lib/aws-ses'
import * as triggers from 'aws-cdk-lib/triggers'

const COSTS_KEY = 'data/aws-costs.json'

interface HomepageStackProps extends cdk.StackProps {
  domainName: string
}

/**
 * The site is a static Next.js export (apps/web/out) in a private S3 bucket,
 * served by CloudFront. The only dynamic part, the contact form, is a Lambda
 * that CloudFront serves at /api/contact. A second Lambda writes the
 * account's AWS costs to data/aws-costs.json once a day for the homepage,
 * and a third counts visits to this site and the ones it links to
 * (/api/hit) and reports them (/api/visits).
 *
 * Construct IDs `Cert`, `Cdn`, `AliasRecord`, `WwwAliasRecord` and
 * `SesIdentity` are kept from the earlier container stack so that those
 * resources update in place instead of being replaced.
 */
export class HomepageStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: HomepageStackProps) {
    super(scope, id, props)

    const { domainName } = props
    const fromAddress = `hello@${domainName}`

    // ── Site bucket (private; only CloudFront can read it) ──────────────────
    const bucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // Everything in it is rebuilt from git on each deploy.
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })

    // ── Contact form Lambda (replaces the Next.js server action) ────────────
    const contactFn = new lambda.Function(this, 'ContactFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda/contact')),
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      environment: {
        SES_FROM_ADDRESS: fromAddress,
        SES_REGION: this.region,
      },
      logGroup: new logs.LogGroup(this, 'ContactFnLogs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    })
    contactFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ses:SendEmail', 'ses:SendRawEmail'],
        resources: ['*'],
      }),
    )
    // IAM auth: only CloudFront (signing with OAC) can call the URL.
    const contactUrl = contactFn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.AWS_IAM })

    // ── Visit counter (/api/hit, /api/visits) ───────────────────────────────
    // Counters only: one item for the total, one per day, one per country.
    const visitsTable = new dynamodb.TableV2(this, 'VisitsTable', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      // Visit history can't be rebuilt from git, so keep it if the stack goes.
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })
    const visitsFn = new lambda.Function(this, 'VisitsFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda/visits')),
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      environment: { TABLE_NAME: visitsTable.tableName },
      logGroup: new logs.LogGroup(this, 'VisitsFnLogs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    })
    visitsTable.grantReadWriteData(visitsFn)
    const visitsUrl = visitsFn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.AWS_IAM })
    const visitsOrigin = origins.FunctionUrlOrigin.withOriginAccessControl(visitsUrl)

    // Pass on only the visitor's country and which site the visit is for.
    // Not the Host header: a function URL rejects the site's own.
    const hitRequestPolicy = new cloudfront.OriginRequestPolicy(this, 'HitRequestPolicy', {
      headerBehavior: cloudfront.OriginRequestHeaderBehavior.allowList('CloudFront-Viewer-Country'),
      queryStringBehavior: cloudfront.OriginRequestQueryStringBehavior.allowList('site'),
      cookieBehavior: cloudfront.OriginRequestCookieBehavior.none(),
    })

    // ── Route 53 hosted zone ─────────────────────────────────────────────────
    const zone = route53.HostedZone.fromLookup(this, 'Zone', { domainName })

    // ── ACM cert (us-east-1 required for CloudFront) ─────────────────────────
    const cert = new acm.Certificate(this, 'Cert', {
      domainName,
      subjectAlternativeNames: [`www.${domainName}`],
      validation: acm.CertificateValidation.fromDns(zone),
    })

    // ── Clean URLs ───────────────────────────────────────────────────────────
    // The export writes /blog as blog.html and / as index.html (/blog/ works too). Map the URL
    // the visitor asked for to that file, so links stay as they are.
    const rewrite = new cloudfront.Function(this, 'CleanUrls', {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request
  var uri = request.uri
  if (uri === '/') {
    request.uri = '/index.html'
  } else if (uri.endsWith('/')) {
    request.uri = uri.slice(0, -1) + '.html'
  } else if (uri.lastIndexOf('.') < uri.lastIndexOf('/')) {
    request.uri = uri + '.html'
  }
  return request
}`),
    })

    // ── CloudFront distribution ──────────────────────────────────────────────
    const distribution = new cloudfront.Distribution(this, 'Cdn', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [
          { function: rewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      additionalBehaviors: {
        '/api/contact': {
          origin: origins.FunctionUrlOrigin.withOriginAccessControl(contactUrl),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          // A function URL rejects requests that carry the site's Host header.
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
        // A GET, not a POST: a signed POST needs the body's hash passed on,
        // and CloudFront won't let a custom policy pass x-amz-content-sha256.
        '/api/hit': {
          origin: visitsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: hitRequestPolicy,
        },
        // Cached for the 5 minutes the Lambda's Cache-Control allows, so page
        // views don't each read the table.
        '/api/visits': {
          origin: visitsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
      },
      // The bucket answers 403 for a missing file (CloudFront may not list it).
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 404,
          responsePagePath: '/404.html',
          ttl: cdk.Duration.minutes(5),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 404,
          responsePagePath: '/404.html',
          ttl: cdk.Duration.minutes(5),
        },
      ],
      domainNames: [domainName, `www.${domainName}`],
      certificate: cert,
    })

    // CloudFront needs lambda:InvokeFunction as well as the
    // lambda:InvokeFunctionUrl permission the origin above adds; AWS
    // requires both for function URLs created since October 2025.
    contactFn.addPermission('AllowCloudFrontInvoke', {
      principal: new iam.ServicePrincipal('cloudfront.amazonaws.com'),
      action: 'lambda:InvokeFunction',
      sourceArn: distribution.distributionArn,
    })

    visitsFn.addPermission('AllowCloudFrontInvoke', {
      principal: new iam.ServicePrincipal('cloudfront.amazonaws.com'),
      action: 'lambda:InvokeFunction',
      sourceArn: distribution.distributionArn,
    })

    // ── Site content ─────────────────────────────────────────────────────────
    // Build first: `pnpm --filter web build` writes apps/web/out.
    const out = path.join(__dirname, '../../apps/web/out')

    // Hashed build files never change, so browsers may keep them for a year.
    // Old ones are kept (prune: false) for pages still open in a browser.
    const assets = new s3deploy.BucketDeployment(this, 'DeployAssets', {
      destinationBucket: bucket,
      sources: [s3deploy.Source.asset(path.join(out, '_next/static'))],
      destinationKeyPrefix: '_next/static/',
      prune: false,
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      memoryLimit: 512,
    })

    // Pages and other files: browsers check for a new copy each visit.
    const pages = new s3deploy.BucketDeployment(this, 'DeployPages', {
      destinationBucket: bucket,
      sources: [s3deploy.Source.asset(out, { exclude: ['_next/static/**'] })],
      // Excluded files are also kept when the deploy prunes the bucket, so
      // the cost snapshot the costs Lambda writes survives each deploy.
      exclude: ['_next/static/*', COSTS_KEY],
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=0, must-revalidate')],
      distribution,
      distributionPaths: ['/*'],
      memoryLimit: 512,
    })
    // Upload the assets before the pages that use them, then clear the CDN.
    pages.node.addDependency(assets)

    // ── AWS cost snapshot (homepage "What this costs" section) ──────────────
    const costsFn = new lambda.Function(this, 'CostsFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda/costs')),
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      environment: { SITE_BUCKET: bucket.bucketName },
      logGroup: new logs.LogGroup(this, 'CostsFnLogs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    })
    costsFn.addToRolePolicy(
      new iam.PolicyStatement({
        // Cost Explorer has no resource-level permissions.
        actions: ['ce:GetCostAndUsage'],
        resources: ['*'],
      }),
    )
    bucket.grantPut(costsFn, COSTS_KEY)

    // Cost Explorer updates a few times a day; once a day is enough and
    // keeps the API bill at about $0.30 a month.
    new events.Rule(this, 'CostsDaily', {
      schedule: events.Schedule.cron({ minute: '0', hour: '12' }),
      targets: [new eventTargets.LambdaFunction(costsFn)],
    })

    // Write a snapshot on deploy too, after the pages, so the file exists
    // without waiting for the first scheduled run.
    new triggers.Trigger(this, 'CostsOnDeploy', {
      handler: costsFn,
      executeAfter: [pages],
      executeOnHandlerChange: true,
    })

    // ── DNS records ──────────────────────────────────────────────────────────
    new route53.ARecord(this, 'AliasRecord', {
      zone,
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
    })
    new route53.ARecord(this, 'WwwAliasRecord', {
      zone,
      recordName: 'www',
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
      deleteExisting: true,
    })

    // ── SES identity (domain) ────────────────────────────────────────────────
    new ses.EmailIdentity(this, 'SesIdentity', {
      identity: ses.Identity.publicHostedZone(zone),
    })

    // ── Outputs ──────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'DistributionDomain', { value: distribution.distributionDomainName })
    new cdk.CfnOutput(this, 'SiteBucketName', { value: bucket.bucketName })
  }
}
