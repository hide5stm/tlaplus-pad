# Examples

このディレクトリは TLA+ Pad の例題・コース・ガイドの外部データ置き場です。
`examples/manifest.json` が一覧を持ち、各例題ディレクトリは次の構成を持ちます。

```
<example-id>/
├── manifest.json
├── <module>.tla
├── <config>.cfg
├── README.ja.md
├── README.en.md
└── LICENSE
```

## manifest.json の主な項目

| 項目 | 用途 |
|---|---|
| `id` | 一意な例題ID（ディレクトリ名と一致） |
| `chapter` | コースでの章番号 |
| `title`, `level`, `goal` | コース画面に表示する教材情報 |
| `expected` | 期待する TLC 結果（`success` / `invariant-violation` / `deadlock`） |
| `concepts` | 学ぶ概念のタグ |
| `sampleName` | サンプル選択欄の表示名 |
| `spec`, `cfg` | 同ディレクトリ内の `.tla` / `.cfg` ファイル名 |
| `license`, `provenance`, `provenanceNote` | ライセンスと出所 |
| `references`, `limitations` | 参考文献とモデルの制約・抽象化 |
| `author`, `sourceUrl`, `sourceRevision`, `modifications`, `attribution` | `third-party` / `adapted` のとき必須の出所・帰属情報 |

## 生成と検証

変更後は次を実行します（`npm run build` / `npm run test:unit` / `npm run test:e2e` でも自動実行されます）。

```bash
npm run examples:build
```

`scripts/build-examples.mjs` が manifest とファイルを検証し、`web/src/learning/examples.generated.js` を生成します。外部ファイルが唯一の情報源です。`npm run examples:check` は生成ファイルが最新かを書き換えずに検査します。ライセンス・出所のルールは `docs/course.md` と `THIRD_PARTY_NOTICES.md` を参照してください。
