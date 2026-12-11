import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';

const OUT = new URL('./', import.meta.url).pathname;
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5173/';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 1 });

const consoleErrors = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`${m.text()} @ ${m.location()?.url || '?'}`);
  if (process.env.VERBOSE) console.log('CONSOLE', m.type(), m.text());
});
page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR: ${e.message}`));

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
};

await page.goto(APP_URL, { waitUntil: 'networkidle' });
await page.waitForSelector('.cm-editor', { timeout: 15000 });
check('エディタが2つ以上表示される', (await page.locator('.cm-editor').count()) >= 2);
const healthText = await page.locator('.health').innerText();
check('Docker サンドボックスが有効', /Docker ready/.test(healthText), healthText);

// --- 1. completion ---------------------------------------------------------
const specEditor = page.locator('.pane.left .cm-content').first();
await specEditor.click();
await page.keyboard.press('Control+End');
await page.keyboard.type('\n\\su');
await page.waitForTimeout(700);
const ac = page.locator('.cm-tooltip-autocomplete');
const acVisible = await ac.isVisible().catch(() => false);
let acText = '';
if (acVisible) acText = (await ac.innerText()).slice(0, 300);
check('補完ポップアップが出る', acVisible, acText.replace(/\n/g, ' | '));
check('補完候補に \\subseteq がある', acText.includes('subseteq'), acText.slice(0, 120));
await page.screenshot({ path: OUT + 'shot-completion.png' });

// Undo the inserted text
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);

// Reload a pristine sample (select change resets the document)
await page.locator('.top-actions select').selectOption('bug');
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);

// --- 2. server lint (SANY) -------------------------------------------------
await page.getByRole('button', { name: /Lint/ }).click();
await page.waitForTimeout(3000);
const diagTabActive = await page.locator('.tab.active', { hasText: '診断' }).count();
check('Lint 後に診断タブが開く', diagTabActive > 0);
const lintStatus = await page.locator('.run-status').innerText();
check('Lint 完了ステータス', /Lint 完了/.test(lintStatus), lintStatus);
await page.screenshot({ path: OUT + 'shot-lint-sany.png' });

// --- 3. local lint (tree-sitter) ------------------------------------------
await page.locator('.pane.left .cm-content').first().click();
await page.keyboard.press('Control+Home');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('Broken == 1 +');
await page.waitForTimeout(2600);
const markers = await page.locator('.cm-lint-marker-error, .cm-lintRange-error').count();
check('構文エラーが gutter に表示される', markers > 0, `markers=${markers}`);
await page.screenshot({ path: OUT + 'shot-lint-local.png' });

// reset
await page.locator('.top-actions select').selectOption('bug');
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(500);

// --- 4. verify success -----------------------------------------------------
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const okCard = await page.locator('.result-card').getAttribute('class');
check('正常な仕様の検証が成功する', okCard.includes('ok'), okCard);
const statsText = await page.locator('.result-card').innerText();
check('TLC 統計が表示される', /生成状態/.test(statsText) && /到達状態/.test(statsText));
await page.screenshot({ path: OUT + 'shot-verify-ok.png' });

// --- 4b. Peterson mutual exclusion ----------------------------------------
await page.locator('.top-actions select').selectOption('peterson');
await page.waitForTimeout(500);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const petersonClass = await page.locator('.result-card').getAttribute('class');
const petersonText = await page.locator('.result-card').innerText();
check('Peterson 相互排他の検証が成功する', petersonClass.includes('ok'), petersonText.split('\n')[0]);
await page.screenshot({ path: OUT + 'shot-peterson.png' });

// --- 5. verify violation ---------------------------------------------------
await page.locator('.top-actions select').selectOption('bug');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.error, .result-card.ok', { timeout: 60000 });
const bugText = await page.locator('.result-card').innerText();
check('反例（不変条件違反）を検出する', /Invariant Invariant is violated/.test(bugText), bugText.split('\n')[0]);
check('反例トレースが表示される', (await page.locator('.trace-state').count()) > 0,
  `states=${await page.locator('.trace-state').count()}`);
await page.screenshot({ path: OUT + 'shot-verify-bug.png' });

// --- 6. translated tab -----------------------------------------------------
await page.getByRole('button', { name: /生成 TLA\+/ }).click();
await page.waitForTimeout(500);
const translated = await page.locator('.editor-host.translated .cm-content').innerText();
check('生成 TLA+ が表示される', /BEGIN TRANSLATION/.test(translated), `${translated.length} chars`);
await page.screenshot({ path: OUT + 'shot-translated.png' });

// --- 7. interactive trace explorer ---------------------------------------
await page.getByRole('button', { name: /トレース/ }).click();
await page.waitForTimeout(500);
const stepCount = await page.locator('.step-pill').count();
check('トレースに全状態が並ぶ', stepCount === 4, `steps=${stepCount}`);
await page.locator('button[title="最初"]').click();
await page.locator('button[title="次へ"]').click();
const changedVars = await page.locator('.trace-var.changed').count();
check('状態間の変数差分が強調される', changedVars > 0, `changed=${changedVars}`);
await page.screenshot({ path: OUT + 'shot-trace-explorer.png' });
await page.locator('.action-link').click();
await page.waitForTimeout(500);
const traceActiveFile = await page.locator('.file-item.active .file-name').innerText();
const traceStatus = await page.locator('.statusbar').innerText();
check('アクションから PlusCal ラベルへジャンプする', traceActiveFile === 'Counter.tla' && /Ln 11/.test(traceStatus), `${traceActiveFile} / ${traceStatus}`);

// --- 8. model (cfg) form editor ------------------------------------------
await page.getByRole('button', { name: 'モデル', exact: true }).click();
await page.waitForTimeout(400);
const constRows = await page.locator('.const-row').count();
check('cfg フォームに定数が表示される', constRows === 2, `rows=${constRows}`);
const maxRow = page.locator('.const-row').nth(1);
await maxRow.locator('input').nth(1).fill('3');
await page.getByRole('button', { name: '適用', exact: true }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'テキストで開く', exact: true }).click();
await page.waitForTimeout(500);
const cfgText = await page.locator('.editor-slot:visible .cm-content').innerText();
check('フォーム編集が cfg に反映される', /Max = 3/.test(cfgText), cfgText.replace(/\n/g, ' | ').slice(0, 120));
await page.screenshot({ path: OUT + 'shot-model-editor.png' });

// --- 9. TLC options -------------------------------------------------------
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /オプション/ }).click();
check('TLC オプションが開く', await page.locator('.options-bar').isVisible());
const coverageInput = page.locator('.options-bar label', { hasText: 'カバレッジ' }).locator('input');
await coverageInput.fill('1');
await page.getByRole('button', { name: '閉じる', exact: true }).click();
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
check('TLC オプション付きで検証できる', /検証成功/.test(await page.locator('.result-card').innerText()));
const coverageShown = await page.locator('details.coverage').count();
check('カバレッジ統計が表示される', coverageShown === 1, `details=${coverageShown}`);

// --- 10. fonts ------------------------------------------------------------
const fontSizes = await page.evaluate(() => ({
  editor: getComputedStyle(document.querySelector('.editor-slot:not([style*="display: none"]) .cm-editor')).fontSize,
  log: getComputedStyle(document.querySelector('.log')).fontSize,
  status: getComputedStyle(document.querySelector('.statusbar')).fontSize,
}));
check('エディタのフォントが 15px', fontSizes.editor === '15px', fontSizes.editor);
check('出力ログのフォントが 16px', fontSizes.log === '16px', fontSizes.log);
check('ステータスバーのフォントが 12px', fontSizes.status === '12px', fontSizes.status);

// --- 11. run history ------------------------------------------------------
await page.getByRole('button', { name: /履歴/ }).click();
await page.waitForTimeout(500);
const historyRows = await page.locator('.history-item').count();
check('実行履歴が保存される', historyRows >= 4, `runs=${historyRows}`);
await page.locator('.history-main').first().click();
await page.waitForTimeout(400);
check('履歴から結果を再表示できる', await page.locator('.history-banner').isVisible());
await page.screenshot({ path: OUT + 'shot-history.png' });

// --- 12. multi-module import ---------------------------------------------
const libTla = `---- MODULE Lib ----\nEXTENDS Naturals\n\nDouble(n) == n * 2\n\n====\n`;
const mainTla = `---- MODULE Main ----\nEXTENDS Naturals, TLC, Lib\n\nVARIABLE x\n\nInit == x = 0\nNext == x' = (x + 1) % 3\nSpec == Init /\\ [][Next]_x\nInv == x \\in 0..Double(1)\n\n====\n`;
const mainCfg = `SPECIFICATION Spec\nINVARIANT Inv\n`;
await page.locator('input[type=file]').setInputFiles([
  { name: 'Lib.tla', mimeType: 'text/plain', buffer: Buffer.from(libTla) },
  { name: 'Main.tla', mimeType: 'text/plain', buffer: Buffer.from(mainTla) },
  { name: 'Main.cfg', mimeType: 'text/plain', buffer: Buffer.from(mainCfg) },
]);
await page.waitForTimeout(900);
const fileNames = await page.locator('.file-item .file-name').allInnerTexts();
check('複数ファイルをインポートできる', ['Lib.tla', 'Main.tla', 'Main.cfg'].every((n) => fileNames.includes(n)), fileNames.join(', '));

const mainRow = page.locator('.file-item', { hasText: 'Main.tla' });
await mainRow.hover();
await mainRow.locator('button[title="検証対象にする"]').click();
const cfgRow = page.locator('.file-item', { hasText: 'Main.cfg' });
await cfgRow.hover();
await cfgRow.locator('button[title="使用する設定にする"]').click();
await page.waitForTimeout(300);
const badges = await page.locator('.file-item .badge.main').count();
check('検証対象モジュールを切り替えられる', badges === 1);

await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const multiText = await page.locator('.result-card').innerText();
check('複数モジュール（EXTENDS Lib）の検証が成功する', /検証成功/.test(multiText), multiText.split('\n')[0]);
await page.screenshot({ path: OUT + 'shot-multimodule.png' });

// --- 8. go-to-definition / references / outline ----------------------------
await page.locator('.file-item', { hasText: 'Main.tla' }).click();
await page.waitForTimeout(300);
const visibleEditor = page.locator('.editor-slot:visible .cm-content');
await visibleEditor.click();
await page.keyboard.press('Control+Home');
for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Home');
for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.press('F12');
await page.waitForTimeout(600);
const activeAfterF12 = await page.locator('.file-item.active .file-name').innerText();
check('F12 で別モジュールの定義へジャンプする', activeAfterF12 === 'Lib.tla', activeAfterF12);

await page.keyboard.press('Shift+F12');
await page.waitForTimeout(500);
const refTabActive = await page.locator('.tab.active', { hasText: '参照' }).count();
check('Shift+F12 で参照検索が開く', refTabActive > 0);
const refs = await page.locator('.ref-item').count();
check('参照が 1 件以上見つかる', refs > 0, `refs=${refs}`);
await page.screenshot({ path: OUT + 'shot-references.png' });

await page.getByRole('button', { name: 'アウトライン' }).click();
await page.waitForTimeout(500);
const outlineText = await page.locator('.outline').innerText();
check('アウトラインにシンボルが表示される', /Double/.test(outlineText), outlineText.split('\n').slice(0, 5).join(' | '));
await page.screenshot({ path: OUT + 'shot-outline.png' });

// --- 9. export -------------------------------------------------------------
const zipPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'ZIP', exact: true }).click();
const zip = await zipPromise;
check('ZIP エクスポートが動作する', zip.suggestedFilename() === 'tlaplus-workspace.zip', zip.suggestedFilename());

// --- 10. persistence across reload ----------------------------------------
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const namesAfterReload = await page.locator('.file-item .file-name').allInnerTexts();
check('リロード後もワークスペースが保持される', namesAfterReload.includes('Main.tla'), namesAfterReload.join(', '));

await page.getByRole('button', { name: /履歴/ }).click();
await page.waitForTimeout(700);
const historyAfterReload = await page.locator('.history-item').count();
check('リロード後も実行履歴が保持される', historyAfterReload >= 4, `runs=${historyAfterReload}`);

check('ブラウザコンソールエラーなし', consoleErrors.length === 0 && badResponses.length === 0,
  `${consoleErrors.slice(0, 3).join(' / ')} || HTTP: ${badResponses.slice(0, 3).join(' / ')}`);

await browser.close();

const failed = results.filter((r) => !r.ok);
await fs.writeFile(OUT + 'results.json', JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
