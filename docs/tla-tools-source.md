# TLA+ Tools の取得元

TLA+ Pad は `tla2tools.jar` を Git リポジトリにも Git 履歴にも保存しません。
`scripts/fetch-tla2tools.sh` が **SHA-256 で固定したプロジェクト管理ミラー** から
取得し、検証してから `tools/tla2tools.jar` に配置します。

## 現在の固定版

| 項目 | 値 |
|---|---|
| 上流 | tlaplus/tlaplus `v1.8.0`（The Clarke） |
| TLA+ Tools | `2.0 2026-12-13` |
| TLC build | `2026.12.13.190036` |
| git revision | `5b5eae3` |
| SHA-256 | `a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6` |
| size | 4,514,485 bytes |
| ミラー Release | `tools-tla2tools-v1.8.0-20261213` |

ミラー URL:

```text
https://github.com/hide5stm/tlaplus-pad/releases/download/tools-tla2tools-v1.8.0-20261213/tla2tools-1.8.0-20261213.jar
```

このアセットは 2026-12-13 時点の公式 `tla2tools.jar` のバイト単位コピーです。
Git のオブジェクトではないため、リポジトリや履歴には含まれません。

## なぜミラーを使うか

上流の `v1.8.0` GitHub Release アセットは複数回差し替えられています
（2026-12-12 と 2026-12-13 で SHA-256 が変更）。公式 URL を直接使うと、
上流の再アップロードだけで CI が失敗します。

TLA+ Pad は次の方針を取ります。

- CI と利用者は **プロジェクト管理の固定 URL + 固定 SHA-256** を使う
- 上流アセットが変わっても、ミラーとハッシュが変わらなければ CI は安定
- 取得した JAR は毎回 SHA-256 を検証
- ミラーを更新するときは新しい Release タグと SHA-256 をセットで更新

## 別のミラーを使う

独自の社内ミラーや閉域ミラーを使う場合:

```bash
export TLA2TOOLS_URL="https://example.internal/tla2tools-1.8.0.jar"
export TLA2TOOLS_SHA256="a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6"
npm run tools:fetch
```

両方の指定を推奨します。`TLA2TOOLS_URL` だけを指定した場合は既定の
SHA-256 と比較されるため、異なる JAR では失敗します。

## ミラーを更新する手順

1. 公式リリースから JAR を取得する
2. `sha256sum tla2tools.jar` と `unzip -p ... META-INF/MANIFEST.MF` を確認する
3. 新しいタグ（例: `tools-tla2tools-v1.9.0-YYYYMMDD`）で prerelease を作成する
4. JAR を Release asset としてアップロードする（Git には追加しない）
5. `scripts/fetch-tla2tools.sh` の URL と SHA-256 を更新する
6. `THIRD_PARTY_NOTICES.md` とこの文書を更新する
7. CI の `npm run tools:fetch` が通ることを確認する

```bash
gh release create tools-tla2tools-v1.9.0-YYYYMMDD \
  tla2tools-1.9.0-YYYYMMDD.jar \
  --title "TLA+ Tools mirror: v1.9.0" --prerelease
```

## ライセンス

TLA+ Tools は MIT License です。全文は `licenses/tla2tools-MIT.txt` にあります。
再配布時も `THIRD_PARTY_NOTICES.md` とこの文書を維持してください。
