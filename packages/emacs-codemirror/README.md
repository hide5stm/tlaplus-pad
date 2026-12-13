# @tlaplus-pad/emacs-codemirror

Emacs 風のキーバインドと kill ring を CodeMirror 6 に追加する再利用パッケージです。

## インストール

同一リポジトリ内では workspace として解決されます。別プロジェクトからはローカルパスで参照できます。

```bash
npm install /path/to/tlaplus-2/packages/emacs-codemirror
```

peer dependency として `@codemirror/commands`, `@codemirror/state`, `@codemirror/view` が必要です。
補完連携を使う場合のみ `@codemirror/autocomplete` も必要です。

## 使い方

```js
import { EditorView, keymap } from '@codemirror/view';
import { emacs } from '@tlaplus-pad/emacs-codemirror';
import { autocompleteAdapter } from '@tlaplus-pad/emacs-codemirror/autocomplete';

const view = new EditorView({
  extensions: [
    emacs({
      enabled: () => preferences.emacsMode, // boolean でも getter でも可
      completion: autocompleteAdapter,      // 省略可
      lineFallbacks: true,                  // Alt-n / Alt-p を追加
    }),
    // ... 他の拡張
  ],
});
```

`keymap.of()` に直接入れたい場合:

```js
import { emacsKeymap } from '@tlaplus-pad/emacs-codemirror';

keymap.of(emacsKeymap({ enabled: true }))
```

## キーバインド

| キー | 動作 |
|---|---|
| `Ctrl-p` / `Ctrl-n` | 上 / 下（補完表示中は候補選択） |
| `Ctrl-b` / `Ctrl-f` | 左 / 右 |
| `Ctrl-a` / `Ctrl-e` | 行頭 / 行末 |
| `Ctrl-k` | 行末まで kill（連続実行は連結） |
| `Ctrl-y` | kill ring から yank |
| `Ctrl-w` / `Alt-w` | 範囲（未選択時は単語）を kill / コピー |
| `Ctrl-d` / `Ctrl-h` | 前方 / 後方削除 |
| `Ctrl-o` / `Ctrl-t` | 行分割 / 文字入れ替え |
| `Ctrl-v` | ページ送り |
| `Ctrl-Shift-v` | システムクリップボードから貼り付け |
| `Ctrl-g` | 補完を閉じる |
| `Alt-p` / `Alt-n` | 上下移動の代替（`lineFallbacks`） |
| `Alt-<` / `Alt->` | バッファ先頭 / 末尾 |

## 設定

```js
emacs({
  enabled: () => prefs.emacsMode,
  commands: myCommands,       // createEmacsCommands() のインスタンス
  completion: myAdapter,      // { isActive, next, prev, close }
  lineFallbacks: false,
  bindings: {
    'Ctrl-v': false,          // 無効化
    'Ctrl-l': myCommand,      // 追加・上書き
  },
});
```

- `enabled` は再生成なしで ON/OFF できます（false を返すと後続のキーマップにフォールバック）
- kill ring は既定で全エディタ共有です。エディタごとに分けたい場合は `createKillRing()` で作成し、`createEmacsCommands({ killRing })` に渡してください
- コマンド単体も `createEmacsCommands()` から取得できます（`killLine`, `yank`, `killRegion`, `copyRegion`）

## テスト

```bash
npm test
```

kill ring の追加・連結・上限・クリアを `node:test` で検証します。
