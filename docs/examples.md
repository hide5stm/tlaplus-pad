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

`provenance` は `original` / `adapted` / `third-party` / `unverified` のいずれかです。独自性を確認できない例題は `unverified` とし、第三者ライセンスは `license` に明記します。

## ビルド時の生成

`npm run examples:build` が `scripts/build-examples.mjs` を実行し、`examples/` を検証して `web/src/learning/examples.generated.js` を生成します。生成ファイルはコミットされていますが、`npm run dev` / `npm run build` / `npm run test:unit` / `npm run test:e2e` の前にも自動実行されます。

検証内容:

- manifest の必須項目、`id` とディレクトリ名の一致、重複ID
- `spec` / `cfg` ファイルの存在、拡張子、パスの安全性、TLA+ モジュールヘッダと終端
- README（日英）と LICENSE ファイルの存在
- ライセンス・出所・参考文献・制約の必須チェック
- REPL レッスンと対比ガイドの必須項目・重複ID

## 例題の追加手順

1. `examples/<id>/` を作成し、`manifest.json`、`.tla`、`.cfg`、`README.ja.md`、`README.en.md`、`LICENSE` を配置する
2. `examples/manifest.json` の `examples` 配列に `<id>` を追加する
3. `npm run examples:build` を実行する
4. 追加した例題の期待結果を TLC で確認し、`docs/course.md` とテストを更新する
