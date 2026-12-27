export interface Project {
  title: string
  description: string
  stack: string[]
  repo?: string
  live?: string
  slug?: string
  featured?: boolean
}

export const projects: Project[] = [
  {
    title: 'przybytek.com',
    description:
      'This site — a personal homepage built with Next.js 15, Tailwind CSS v4, and deployed to AWS via CDK. ECS Fargate + CloudFront + Route 53.',
    stack: ['Next.js', 'Tailwind CSS', 'TypeScript', 'AWS CDK', 'ECS Fargate', 'CloudFront'],
    repo: 'https://github.com/przybo/homepage',
    live: 'https://przybytek.com',
    featured: true,
  },
  {
    title: 'Pantheon',
    description:
      'An interconnected encyclopedia and knowledge graph of gods and spirits from world mythologies, religions, folklore and fictional settings, linked by how they relate.',
    stack: ['TypeScript', 'React', 'AWS Amplify'],
    live: 'https://pantheon.przybytek.com',
  },
  {
    title: 'ESDF Keybind Studio',
    description:
      'Builds World of Warcraft keybinds, action-bar layouts and screen layouts for every class and spec, from ESDF movement rules. A desktop app, a web version and an in-game addon.',
    stack: ['TypeScript', 'React', 'Tauri', 'Rust', 'Lua', 'AWS CDK'],
    live: 'https://wow-keybind-studio.przybytek.com',
  },
  {
    title: 'Murder Board',
    description:
      'A detective-style investigation board: pin case cards, draw connections between clues and work several cases at once, on desktop or mobile.',
    stack: ['TypeScript', 'React', 'AWS CDK', 'Lambda', 'DynamoDB'],
    repo: 'https://github.com/przybytek/murder-board',
    live: 'https://murder-board.przybytek.com',
  },
  {
    title: 'Example Project',
    description:
      'A placeholder for your next project. Describe what problem it solves and what makes it interesting.',
    stack: ['TypeScript', 'Node.js', 'PostgreSQL'],
    repo: 'https://github.com/przybo',
    featured: true,
  },
]
