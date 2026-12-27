import * as path from 'node:path'
import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import * as acm from 'aws-cdk-lib/aws-certificatemanager'
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront'
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as route53 from 'aws-cdk-lib/aws-route53'
import * as targets from 'aws-cdk-lib/aws-route53-targets'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment'
import * as ses from 'aws-cdk-lib/aws-ses'

interface HomepageStackProps extends cdk.StackProps {
  domainName: string
}

/**
 * The site is a static Next.js export (apps/web/out) in a private S3 bucket,
 * served by CloudFront. The only dynamic part, the contact form, is a Lambda
 * that CloudFront serves at /api/contact.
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
      },
      // The bucket answers 403 for a missing file (CloudFront may not list it).
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 404, responsePagePath: '/404.html', ttl: cdk.Duration.minutes(5) },
        { httpStatus: 404, responseHttpStatus: 404, responsePagePath: '/404.html', ttl: cdk.Duration.minutes(5) },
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
      exclude: ['_next/static/*'],
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=0, must-revalidate')],
      distribution,
      distributionPaths: ['/*'],
      memoryLimit: 512,
    })
    // Upload the assets before the pages that use them, then clear the CDN.
    pages.node.addDependency(assets)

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
