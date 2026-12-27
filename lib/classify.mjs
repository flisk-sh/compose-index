// What an image is, and what a line of the importer's plan means for the person who runs the stack.

// First match wins. Each rule is tested against the image without its registry, tag and digest.
const TOOLS = [
  ['PostgreSQL', /(^|\/)(postgres|postgresql|postgis|pgvector|timescaledb(-ha)?|pgvecto-rs|vectorchord-postgres|postgresql-repmgr)$/],
  ['PgBouncer', /pgbouncer/],
  ['pgAdmin', /pgadmin/],
  ['MySQL', /(^|\/)(mysql|mysql-server|percona)$/],
  ['MariaDB', /mariadb/],
  ['MongoDB', /(^|\/)(mongo|mongodb|mongodb-community-server)$/],
  ['Mongo Express', /mongo-express/],
  ['Redis', /(^|\/)(redis|redis-stack|redis-stack-server)$/],
  ['Valkey', /(^|\/)valkey(-bundle)?$/],
  ['RabbitMQ', /rabbitmq/],
  ['Kafka', /(^|\/)(kafka|cp-kafka|kafka-native|redpanda)$/],
  ['ZooKeeper', /zookeeper/],
  ['NATS', /(^|\/)nats$/],
  ['Elasticsearch', /(^|\/)elasticsearch$/],
  ['OpenSearch', /(^|\/)opensearch$/],
  ['Kibana', /(^|\/)kibana$/],
  ['Meilisearch', /meilisearch/],
  ['Typesense', /typesense/],
  ['ClickHouse', /clickhouse/],
  ['MinIO', /(^|\/)(minio|mc)$/],
  ['nginx', /(^|\/)(nginx|nginx-unprivileged|nginx-proxy)$/],
  ['Traefik', /traefik/],
  ['Caddy', /(^|\/)caddy$/],
  ['Prometheus', /(^|\/)prometheus$/],
  ['Grafana', /(^|\/)grafana(-oss|-enterprise)?$/],
  ['Loki', /(^|\/)loki$/],
  ['Jaeger', /jaeger|all-in-one$/],
  ['OpenTelemetry', /opentelemetry-collector/],
  ['Keycloak', /keycloak/],
  ['Memcached', /memcached/],
  ['Qdrant', /qdrant/],
  ['Weaviate', /weaviate$/],
  ['Milvus', /milvus$/],
  ['Ollama', /(^|\/)ollama$/],
  ['Mail catcher', /mailhog|mailpit|mailcatcher|maildev/],
  ['Adminer', /(^|\/)adminer$/],
  ['phpMyAdmin', /phpmyadmin/],
  ['Temporal', /temporalio\/(auto-setup|server)/],
];

/** `ghcr.io/a/b:${TAG:-1.2}@sha256:…` -> { name: 'a/b', tag: '1.2' }. A tag from a variable without a default is ''. */
export function splitImage(image) {
  const plain = String(image)
    .replace(/\$\{[A-Za-z_]\w*:?-([^${}]*)\}/g, '$1')
    .replace(/\$\{[^}]*\}|\$[A-Za-z_]\w*/g, '')
    .replace(/@sha256:.*$/, '');
  const slash = plain.lastIndexOf('/');
  const colon = plain.indexOf(':', slash + 1);
  const path = colon < 0 ? plain : plain.slice(0, colon);
  const parts = path.split('/').filter(Boolean);
  if (parts.length > 1 && /[.:]|^localhost$/.test(parts[0])) parts.shift();
  if (parts[0] === 'library') parts.shift();
  return { name: parts.join('/').toLowerCase(), tag: colon < 0 ? null : plain.slice(colon + 1) };
}

export function toolOf(image) {
  const { name } = splitImage(image);
  return TOOLS.find(([, re]) => re.test(name))?.[0] ?? null;
}

// Lines that only explain the plan: the service still starts and does the same work.
const NOTES = [
  /uses YAML anchors/,
  /container_name .* is dropped/,
  /^restart not set for/,
  /publishes extra container ports/,
  /lists several ports .* it stays private/,
  /^not (read|applied);/,
];

const LOSSES = [
  ['Volume not mounted', /volume .* is not translated/],
  ['Service left out', /not imported|not a map|not usable as a service name/],
  ['No web address chosen', /no single HTTP container port/],
  ['Health check path refused', /health path/],
  ['Env file not used', /env_file/],
  ['Network mode not kept', /network_mode/],
  ['Secret or config not mounted', /secret|config "/],
  ['Build arguments not used', /build\.args/],
  ['Include or extends not read', /include or extends|`extends`/],
];

/** One line of the plan -> { type: 'note' } or { type: 'loss', label, keys }. An unknown line counts as a loss. */
export function classify(reason) {
  if (NOTES.some((re) => re.test(reason))) return { type: 'note' };
  const keys = reason.match(/keys not translated: (.+)$/)?.[1].split(', ');
  if (keys) return { type: 'loss', label: 'Setting not kept', keys };
  const other = reason.match(/^service "[^"]*" ([\w.]+)/)?.[1];
  const label = LOSSES.find(([, re]) => re.test(reason))?.[0];
  return label ? { type: 'loss', label, keys: [] } : { type: 'loss', label: 'Setting not kept', keys: other ? [other] : [] };
}

/** full: every service came over and nothing was lost. most: every service, with losses. some / none: services are missing. */
export function grade({ services, imported, losses }) {
  if (imported === 0) return 'none';
  if (imported < services) return 'some';
  return losses > 0 ? 'most' : 'full';
}
