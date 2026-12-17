# Podman 対応

TLA+ Pad は Docker に加えて rootless Podman で動作します。Pad 本体・
socket-proxy・TLC 実行コンテナのすべてを Podman 上で起動できます。

## 必要なもの

- Podman（rootless 推奨）
- `podman-compose`、または Compose を扱える `podman compose`
- systemd user session（API socket の自動起動に利用）
- ログイン中のユーザー向け `/etc/subuid` / `/etc/subgid`
- TLA+ Pad の実行ユーザーが Podman API socket にアクセスできること

Debian 12 / Ubuntu では `podman` と `podman-compose` をパッケージで導入できます。

```bash
sudo apt-get install podman podman-compose
systemctl --user enable --now podman.socket
```

rootless Podman の API socket は通常
`/run/user/$(id -u)/podman/podman.sock` です。`loginctl enable-linger "$USER"`
を有効にすると、ログアウト後も socket を維持できます。

## 起動と停止

```bash
npm run podman:up     # JRE イメージ build + Podman socket 確認 + compose up
npm run podman:down   # Podman compose down
npm run podman:logs   # Pad のログ
```

`npm run podman:up` は `scripts/docker-up.sh` を
`PAD_CONTAINER_ENGINE=podman` で実行します。スクリプトは次を行います。

1. `podman.socket` が無ければ `systemctl --user start podman.socket` を実行
2. `podman build -t tlaplus-pad-jre:17 docker` でサンドボックスイメージを作成
3. rootless 判定（`podman info --format '{{.Host.Security.Rootless}}'`）
4. `.env` のモード依存キーを更新
   - `PAD_CONTAINER_ENGINE=podman`
   - `PAD_ROOTLESS=1`
   - `PAD_UID=0` / `PAD_GID=0`（rootless ではコンテナ root がホストユーザーに対応）
   - `DOCKER_SOCKET_PATH=/run/user/<uid>/podman/podman.sock`
5. `podman compose` または `podman-compose` でスタックを起動
6. `http://127.0.0.1:8787/api/health` が healthy になるまで待機

## 構成と互換性

Pad コンテナ内には Docker CLI が入っていますが、これは **Docker 互換 API
クライアント** として使います。Podman の socket-proxy 経由で Podman API に
接続するため、ホストに Docker デーモンは不要です。

```text
Pad コンテナ (docker CLI → tcp://socket-proxy:2375)
  └─ socket-proxy (HAProxy)
       └─ Podman API socket (/run/user/<uid>/podman/podman.sock)
            ├─ Pad コンテナ
            ├─ socket-proxy
            └─ 1 実行ごとの TLC コンテナ
```

- `server/docker.mjs` は `/api/health` で `docker.engine: "podman"` を返します。
- rootless 判定は `.env` の `PAD_ROOTLESS`、コンテナ内の `/proc/self/uid_map`、
  ホスト実行時は `podman info` を組み合わせます。
- cgroup 情報は Docker 互換 API の `CgroupVersion` / `CgroupDriver` から取得します。
- Dockerfile / Compose のベースイメージは Podman の short-name 解決を避けるため
  `docker.io/...` の完全修飾名にしています。
- TLC コンテナの `--memory` / `--cpus` / `--read-only` / `--cap-drop ALL` /
  `--ulimit` / bind mount は Podman API 経由でそのまま適用されます。

## 動作確認

```bash
curl -s http://127.0.0.1:8787/api/health | jq '.engine, .docker'
node scripts/rootless-check.mjs
node scripts/compose-smoke.mjs
APP_URL=http://127.0.0.1:8787/ npm run test:e2e
```

確認済み環境:

- Debian 12
- Podman 4.3.1（rootless, crun, netavark, cgroup v2 / systemd）
- podman-compose 1.0.3
- Podman API 1.41

この環境で rootless 判定、socket-proxy 経由の TLC 実行、E2E 157 項目が成功しています。
GitHub Actions の `podman` ジョブでも同じ手順（rootless Podman + rootless-check +
compose smoke + E2E 157 項目）を実行しています。

## Docker との切り替え

`.env` の `PAD_CONTAINER_ENGINE` が使用エンジンです。

```bash
# Docker から Podman へ
npm run docker:down
npm run podman:up

# Podman から Docker へ
npm run podman:down
npm run docker:up
```

`npm run docker:down` / `npm run podman:down` はそれぞれの Compose スタックを停止します。
TLA+ Pad の UI データはブラウザの IndexedDB / localStorage にあり、切り替えても保持されます。
`runtime/` と `tools/` は共有されます。

## CLI

`bin/tla` は `.env` の `PAD_CONTAINER_ENGINE` を見て Docker / Podman を自動選択します。
`PAD_CONTAINER_ENGINE=podman ./bin/tla tlc Spec.tla` のように明示指定も可能です。

## 注意

- Podman 4.3 では `podman compose` サブコマンドが無いため、`podman-compose` を
  フォールバックとして使用します。新しい Podman では `podman compose` を優先します。
- rootless Podman のネットワークは netavark / slirp4netns / pasta に依存します。
  コンテナ間 DNS（`socket-proxy` 名の解決）が利用できる必要があります。
- rootful Podman でも動く構成ですが、検証は rootless Podman を対象にしています。
- socket-proxy は Podman API の必要エンドポイントだけを許可しますが、コンテナ作成
  権限は残ります。信頼できるローカル環境でのみ使用してください。
