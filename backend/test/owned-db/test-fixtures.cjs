const {
  IMAGE,
  DATA_DIRECTORY,
  OWNER_LABEL,
  NONCE_LABEL,
  DATABASE_LABEL,
} = require('./guard.cjs');

function exampleProof() {
  const nonce = 'a'.repeat(32);
  return {
    version: 1,
    nonce,
    containerId: 'b'.repeat(64),
    containerName: `haretna-w00-${nonce}`,
    database: `haretna_w00_${nonce}`,
    username: `haretna_w00_${nonce}`,
    password: 'x'.repeat(43),
    port: 49152,
    image: IMAGE,
    dockerEndpoint: 'unix:///var/run/docker.sock',
  };
}

function exampleInspection(proof = exampleProof()) {
  return {
    id: proof.containerId,
    name: `/${proof.containerName}`,
    image: IMAGE,
    labels: {
      [OWNER_LABEL]: 'w00',
      [NONCE_LABEL]: proof.nonce,
      [DATABASE_LABEL]: proof.database,
    },
    mounts: [],
    tmpfs: { [DATA_DIRECTORY]: 'rw,noexec,nosuid,size=268435456' },
    configuredPorts: {
      '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: String(proof.port) }],
    },
    ports: {
      '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: String(proof.port) }],
    },
    running: true,
    privileged: false,
    networkMode: 'default',
  };
}

module.exports = { exampleProof, exampleInspection };
