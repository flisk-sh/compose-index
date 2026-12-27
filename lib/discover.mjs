// Finds candidate repositories with GitHub's repository search. Uses the gh CLI, which reads GH_TOKEN in Actions.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

const TOPICS = ['docker-compose', 'self-hosted', 'selfhosted', 'microservices', 'docker', 'fullstack', 'saas', 'nextjs', 'django', 'fastapi',
  'laravel', 'rails', 'golang', 'spring-boot', 'nestjs', 'rag', 'llm', 'ai-agents', 'crm', 'cms', 'ecommerce', 'monitoring', 'observability',
  'analytics', 'postgresql', 'redis', 'kafka', 'rabbitmq', 'celery', 'boilerplate', 'starter-template', 'homelab', 'chat', 'workflow',
  'low-code', 'mlops', 'data-engineering', 'authentication', 'project-management', 'social-network'];
const BANDS = ['>10000', '3000..10000', '1000..3000', '500..1000', '300..500', '200..300'];

export function queries(since) {
  const rest = `archived:false pushed:>=${since}`;
  return [
    ...BANDS.map((b) => `"docker compose" in:readme stars:${b} ${rest}`),
    ...TOPICS.map((t) => `topic:${t} stars:>=200 ${rest}`),
  ];
}

async function searchPage(q, page) {
  const params = { q, sort: 'stars', order: 'desc', per_page: '100', page: String(page) };
  const args = ['api', '-X', 'GET', 'search/repositories', ...Object.entries(params).flatMap(([k, v]) => ['-f', `${k}=${v}`])];
  const { stdout } = await run('gh', args, { maxBuffer: 64e6 });
  return JSON.parse(stdout).items;
}

/** The part of GitHub's answer that the index keeps. */
export const toProject = (r) => ({
  repo: r.full_name, about: r.description ?? '', stars: r.stargazers_count, lang: r.language ?? '', pushed: r.pushed_at,
  topics: r.topics ?? [], license: r.license?.spdx_id ?? '',
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Repositories found, by full name. A failed query is retried once and then reported, never silently dropped. */
export async function discover({ since, pages = 2, log = console.log }) {
  const found = new Map();
  const failed = [];
  for (const q of queries(since)) {
    for (let page = 1; page <= pages; page++) {
      let items;
      for (let attempt = 0; attempt < 2 && !items; attempt++) {
        try { items = await searchPage(q, page); } catch (err) { log(`  search failed: ${err.message.split('\n')[0]}`); if (attempt === 0) await wait(20_000); }
      }
      await wait(2100); // GitHub allows 30 searches a minute
      if (!items) { failed.push(`${q} (page ${page})`); break; }
      for (const r of items) {
        if (r.fork || r.private) continue;
        found.set(r.full_name, toProject(r));
      }
      if (items.length < 100) break;
    }
  }
  return { found, failed };
}
