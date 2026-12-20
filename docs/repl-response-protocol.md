# REPL 応答プロトコル設計（v0.9.2 D01/D02）

対象: `shared/repl-protocol.js`, `shared/tla-unicode.js` とは独立した REPL 層、
`server/repl-protocol.mjs`, `server/repl.mjs`, `server/index.mjs`,
`web/src/learning/repl-client.js`, `ReplCourseModal.jsx`, `ReplModal`,
`web/src/learning/repl-value.js`

## 目的

REPL 評価の「入力が受理されたこと」と「出力が完了したこと」を曖昧にせず、
古い応答・タイムアウト・出力上限・セッション終了が誤採点につながらないようにする。
プロトコル処理（ANSI・プロンプト・出力境界）と値比較（集合/タプル）も分離する。

## 状態機械（クライアント）

```
IDLE --start--> STARTING --startup prompt--> READY
READY --submit--> SUBMITTING --ack ok--> WAITING --fresh prompt--> READY
SUBMITTING/WAITING/READY/STARTING --timeout / lost ack / lost boundary /
 malformed response / missing / exited / dispose--> FAILED or CLOSED (TERMINAL)
```

- `STARTING` の間は入力不可。起動ログの末尾にプロンプトが揃った時点で `READY`。
- 演習中（`SUBMITTING`/`WAITING`）は次の入力・別演習への切替を禁止する。
- `FAILED`/`CLOSED` から `READY` へは戻らない。再試行は新しいセッションを開く。
- 1 セッションの poll は常に高々 1 件 in-flight。完了後にのみ次の poll を予約する。
- セッション世代・入力 epoch・poll epoch を照合し、`dispose` 後や入力前の古い応答は
  UI 状態にも採点にも反映しない。
- 進捗コールバックは 1 試行につき高々 1 回。pending を先にクリアしてから通知する。

## API 契約（既存 `/api/repl/*` の互換拡張）

### `POST /api/repl/start`

既存 `{ ok, sessionId }` を維持する。

### `GET /api/repl/poll?sessionId=...`

```json
{
  "ok": true,
  "sessionId": "repl-...",
  "revision": 12,
  "outputStart": 120,
  "outputEnd": 420,
  "output": "retained decoded output...",
  "alive": true,
  "exitCode": null
}
```

- オフセットは JS UTF-16 code unit（`String.length` と同じ）。サーバーは
  `StringDecoder('utf8')` でチャンク境界をまたぐ UTF-8 を正しくデコードしてから
  文字列へ追加する。
- `outputStart` は保持バッファの絶対開始位置、`outputEnd` は排他的終了位置。
  `output.length === outputEnd - outputStart` を常に満たす。
- 上限超過時は先頭を切り詰め、`outputStart` を増やし、`outputEnd` は後退させない。
  `revision` は変更ごとに非減少で増加する。
- セッションなしは 200 `{ ok: true, missing: true, sessionId, revision: 0,
  outputStart: 0, outputEnd: 0, output: "", alive: false, exitCode: null }`。

### `POST /api/repl/input`

リクエスト: `{ sessionId, input, requestId? }`

- サーバーは入力受理前に未完了の前回入力がないことを確認する（1 セッション 1 件）。
- 受理した入力の境界 `acceptedAtOutputEnd`（受理直前の絶対 `outputEnd`）と
  `acceptedRevision`、`requestId` を返す。

```json
{
  "ok": true,
  "sessionId": "repl-...",
  "requestId": "req-...",
  "acceptedAtOutputEnd": 120,
  "acceptedRevision": 11
}
```

- 前回評価が未完了なら 409（`reason: busy` / `lost`）、終了済みなら 410。
- クライアントは送信前に poll を一時停止し、ack 受領後に新しい epoch で poll を
  再開する。ack 前に到着した poll 応答や境界を採点に使わない。
- ack が届かない・不正・HTTP エラー（受理不明）の場合は自動再送せず、セッションを
  終了してエラー表示する。

### `POST /api/repl/close`

- 既存どおり冪等（不在時の再 close は `{ ok: true, alreadyClosed: true }`）。
- セッションの一覧からの削除と timer 解除を行い、`session.close()` の cleanup
  エラーを握りつぶさず 500 で返す。
- 上限 2 セッション・30 分自動終了・出力上限 20 万/保持 15 万 UTF-16 code unit・
  入力上限 20,000 文字は維持する。

## フレーム解析と採点（D02）

1. クライアントは `acceptedAtOutputEnd` 以降の文字列だけを poll snapshot から切り出す。
   - `outputStart > acceptedAtOutputEnd` なら保持バッファの切り詰めが評価区間の先頭に
     重なったため失敗（採点しない・セッション終了）。
   - `outputStart <= acceptedAtOutputEnd` なら切り詰めが境界より前でも完全な区間を採点可。
2. `parseReplFrame` が末尾の完全な `(tla+)` プロンプト行だけを認識・除去する。
   ANSI はプロトコル認識時のみ除去し、文字列中の `(tla+)` は変更しない。
   不完全なプロンプトや未知出力は未完了・不一致として扱う。
3. 抽出済みの値を `matchesReplExpected`（`repl-value.js`）で比較する。
   - 集合 `{...}` は順序を無視して再帰的に正規化。
   - タプル `<<...>>` は要素順を保持。文字列・引用符・エスケープ・コンマを保持。
   - 括弧の不整合や未知形式は推測せず元文字列のまま（異なる値を同一視しない）。
   - 関数・レコードの一般的な TLA+ 意味的同値判定は対象外（将来課題）。
4. タイムアウト（既定 15 秒）は評価完了ではなく失敗状態。セッションを閉じ、遅延した
   応答を後続試行へ帰属させない。

## テスト

- `server/test/repl-protocol.test.js`: オフセット・revision・UTF-8 分割チャンク・
  入力 1 件制約・プロンプト境界・切り詰めによる境界喪失・終了状態。
- `web/test/repl-client.test.js`: T01-01〜T01-12（連続採点、古い poll、単一 in-flight、
  ack 前 poll、タイムアウト、ack 喪失、cap 交差/境界前切り詰め、dispose 競合、
  異常終了/missing、Unicode、通常コマンド）。
- `web/test/learning.test.js`: T02-01〜T02-09 の純粋値比較・フレーム解析。
- 既存 E2E: 通常 REPL（T01-12）と基礎演習の実コンテナ経路。
