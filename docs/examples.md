# 例題データの外部ファイル化

TLA+ Pad の例題・TLC コース・REPL 基礎演習・言語対比ガイドは、ルートの `examples/` 配下に外部ファイルとして管理しています。

## ディレクトリ構成

```
examples/
├── manifest.json
├── README.md
├── <example-id>/
│   ├── manifest.json
│   ├── <Module>.tla
│   ├── <Config>.cfg
│   ├── README.ja.md
│   ├── README.en.md
│   └── LICENSE
├── repl/
│   └── lessons.json
└── guides/
    └── language-comparison.json
```

`examples/manifest.json` の `examples` 配列がコースの並び順です。

## manifest.json の項目

| 項目 | 説明 |
|---|---|
| `id` | 例題ID。ディレクトリ名と一致させる |
| `chapter` | コース章番号 |
| `title`, `level`, `goal` | コース画面の表示情報 |
| `expected` | 期待する TLC 結果（`success` / `invariant-violation` / `deadlock`） |
| `concepts` | 学習概念タグ |
| `sampleName` | サンプル選択欄の表示名 |
| `spec`, `cfg` | 同ディレクトリ内の `.tla` / `.cfg` ファイル名 |
| `license`, `provenance`, `provenanceNote` | ライセンスと出所情報 |
| `references`, `limitations` | 参考文献とモデルの制約・抽象化 |

`provenance` は `original` / `adapted` / `third-party` / `unverified` のいずれかです。独自性を確認できない例題は `unverified` とし、第三者ライセンスは `license` に SPDX 形式で明記します。

`provenance` が `third-party` または `adapted` の場合は、帰属と監査のため次の項目も必須です。

- `author` — 原著作者
- `sourceUrl` — 元資料の http(s) URL
- `sourceRevision` — 参照したリビジョン・バージョン
- `modifications` — 加えた変更
- `attribution` — 必要な帰属表示

## ビルド時の生成

`npm run examples:build` が `scripts/build-examples.mjs` を実行し、`examples/` を検証して `web/src/learning/examples.generated.js` を生成します。生成ファイルはコミットします。`npm run dev` / `npm run build` / `npm run test:e2e` の前には自動生成され、`npm run test:unit` と `npm run examples:check` は生成結果がコミット済みファイルと一致しなければ失敗します（`npm run examples:build` を実行して更新してください）。CI でも `examples:check` を実行します。

検証内容:

- ルート manifest の `schemaVersion: 1`、例題IDの一意性、参照する `replCourse` / `languageGuides` ファイルの存在
- manifest の必須項目、`id` とディレクトリ名の一致、配列要素の型（`concepts` など）
- `spec` / `cfg` ファイルの存在、拡張子、パスの安全性、TLA+ モジュールヘッダ/終端、**モジュール名と `.tla` ファイル名の一致**
- README（日英）と LICENSE ファイルの存在
- ライセンス・出所・参考文献・制約の必須チェック、第三者/改変例題の author / sourceUrl / sourceRevision / modifications / attribution
- REPL レッスンと対比ガイドの必須項目・配列要素の型・重複ID

## 例題の追加手順

1. `examples/<id>/` を作成し、`manifest.json`、`.tla`、`.cfg`、`README.ja.md`、`README.en.md`、`LICENSE` を配置する
2. `examples/manifest.json` の `examples` 配列に `<id>` を追加する
3. `npm run examples:build` を実行する
4. 追加した例題の期待結果を TLC で確認し、`docs/course.md` とテストを更新する
