# 青空文庫テキストチェッカー

青空文庫形式のテキストを、ブラウザの中だけで検査する単一 HTML のツールです。
入力した本文は外部に送信されず、サーバーも使いません。

公開ページ: <https://takoyaki1208.f5.si/aozora.html>

## 主な機能

- **ルビ・注記の検査** — `｜《》` のルビ記法、`［＃…］` の注記の閉じ忘れや対応のずれを検出
- **かなの混在チェック** — ひらがな「へ・べ・ぺ」とカタカナ「ヘ・ベ・ペ」の使い分けを確認
- **半角文字の検出** — 半角英数字・半角カナ・半角スペースを行単位で検出
- **文字コードの判定** — JIS X 0208 外の文字や CP932 拡張文字を判定
- **エンコーディング切替** — UTF-8 / Shift_JIS の自動判別と手動切り替え
- **凡例・奥付の除外** — 冒頭の凡例ブロックと末尾の底本・奥付ブロックをチェック対象から除外（初期値 ON、行番号はファイル全体のまま保持）
- **結果の絞り込み** — チェック後、検出された問題を「問題の種類」（ルビ／注記／かな混在／半角文字／JIS X 0208外）と「警告レベル」（エラー／注意／情報）のチップで絞り込み。各チップには全件検出時の種類別・レベル別の合計数を表示します。チップをクリックして ON / OFF すると、一覧・本文ハイライト・「前へ / 次へ」に即時反映されます
- **問題一覧** — 行番号・該当箇所・理由を一覧表示し、選択した箇所を本文上でハイライト
- **フィルタ** — 重大度・種類での絞り込みと「前へ / 次へ」移動
- **テーマ切替** — ライト / ダークテーマ（サイト共通の `darkModeEnabled` を使用）
- **ファイル入力** — テキストの貼り付けに加え、`.txt` ファイルのドラッグ＆ドロップに対応
- **使い方ガイド** — 右上の目立つボタン「使い方」から `aozora-guide.html` を別タブで開き、画面の見方とカテゴリ別のチェック項目をツールを見ながら確認できる（ガイドも単一 HTML・通信なし）
- **フィードバック窓口** — 誤検知・バグ報告、機能要望、感想を送れる専用ページ `aozora-feedback.html`。右上の「フィードバック」ボタンから開き、Google フォームへバックグラウンド送信する。チェッカー本体とガイドは引き続き外部通信しない

## 使い方

1. `index.html` をブラウザで開く（または公開ページへアクセス）
2. 本文を貼り付けるか、`.txt` ファイルを画面にドロップ
3. 「チェック実行」を押す（「凡例・奥付を除外する」は初期状態で ON です）
4. 検出後、結果エリアの「問題の種類」「警告レベル」チップで表示を絞り込む
5. 問題を一覧から選ぶと、本文の該当箇所がハイライトされます

右上の「使い方」を押すと、使い方ガイド（`aozora-guide.html`）が新しいタブで開きます。
ガイドは別タブに残したままツールを操作できるので、画面の見方やカテゴリ別のチェック項目を確認しながら使えます。

オフラインでも動作します。フォントと JIS X 0208 の判定表は `index.html` に埋め込まれています。

ツール右上の「フィードバック ↗」（「使い方」の右隣）またはフッターの「誤検知の報告・ご意見はこちら」、ガイドのフッター・「困ったとき（07 — FAQ）」・「データの扱いとテーマ（08 — DATA & THEME）」から、フィードバック窓口 `aozora-feedback.html` を開けます。
チェッカー本体とガイドは外部へ通信しません。外部へ送信するのは、フィードバックページで「送信する」を押したときの Google フォーム送信だけです。

## 開発

`index.html`・`aozora-guide.html`・`aozora-feedback.html` は `src/` のファイルから生成されます。ビルドには Python 3 が必要です。

```sh
python tools/build.py            # index.html・aozora-guide.html・aozora-feedback.html を生成
python tests/run_tests.py        # ヘッドレス Chrome で回帰テストを実行
python tests/check_guide.py      # 使い方ガイドの静的チェック
python tests/check_feedback.py   # フィードバックページと各ページの導線の静的チェック
```

公開サイト向け（ツールを開くリンクを `aozora.html` に向ける）には、出力先を分けてビルドします。

```sh
python tools/build.py --tool-href aozora.html --out-dir dist
# dist/index.html を公開先の aozora.html へ、
# dist/aozora-guide.html を公開先の aozora-guide.html へ、
# dist/aozora-feedback.html を公開先の aozora-feedback.html へコピー
```

テストの実行には Chrome / Chromium / Edge のいずれかが必要です。
別の場所のブラウザを使う場合は環境変数 `CHROME_PATH` で指定してください。

### ディレクトリ構成

```text
.
├── index.html             # ビルド済みの単一 HTML（そのまま配布・公開できる）
├── aozora-guide.html      # ビルド済みの使い方ガイド（単一 HTML・別タブで開く）
├── aozora-feedback.html   # ビルド済みのフィードバック送信ページ（Google フォーム送信のみ許可）
├── src/
│   ├── template.html      # ツールの HTML の骨格（style / script の差し込み口）
│   ├── style.css          # ツールのスタイル（フォントはプレースホルダ）
│   ├── core.js            # チェックエンジン・文字コード判定・JIS 判定
│   ├── ui.js              # 画面の描画・イベント処理
│   ├── tables.json        # JIS X 0208 / CP932 判定表（Base64）
│   ├── guide.html         # 使い方ガイドの HTML の骨格
│   ├── guide.css          # 使い方ガイドのスタイル
│   ├── guide.js           # テーマ切替・目次ハイライト（ガイドとフィードバックで共用）
│   ├── feedback.html      # フィードバックページの HTML の骨格
│   ├── feedback.css       # フィードバックページの追加スタイル（guide.css の後に読み込み）
│   └── feedback.js        # Google フォーム設定（CONFIG）と送信処理
├── fonts/                 # 埋め込みフォント（woff2）とライセンス
├── tools/
│   └── build.py           # 単一 HTML へのビルドスクリプト
└── tests/
    ├── run_tests.py       # ヘッドレスブラウザでのテストランナー
    ├── tests.js           # テスト本体
    ├── check_guide.py     # ガイドの静的チェック
    └── check_feedback.py  # フィードバックページと導線の静的チェック
```

### ビルドの仕組み

`tools/build.py` は次の処理を行います。

1. `style.css` / `guide.css` のフォント用プレースホルダを `fonts/*.woff2` の Base64 データに置換
2. `core.js` の判定表プレースホルダを `tables.json` のデータに置換
3. `template.html` の `/*__STYLE__*/` と `/*__SCRIPT__*/` を置換して `index.html` を出力
4. `guide.html` の `/*__STYLE__*/`・`/*__SCRIPT__*/`・`__TOOL_HREF__` を置換して `aozora-guide.html` を出力
   （`--tool-href` の既定値は `index.html`。公開用は `aozora.html` を指定）
5. `feedback.html` の `/*__STYLE__*/` に `guide.css` + `feedback.css`、`/*__SCRIPT__*/` に `feedback.js` + `guide.js`、`__TOOL_HREF__` にツールへのリンクを差し込んで `aozora-feedback.html` を出力

未置換のプレースホルダが残っていないこと、スクリプト内に `</script` が含まれないことを確認してから書き出します。

### フィードバックの送信先（Google フォーム）

`src/feedback.js` の先頭にある `CONFIG` を書き換えると、送信先フォームや質問 ID を変更できます。

```js
var CONFIG = {
  FORM_ID: '1FAIpQLSe8zv5uODhKTxpyRteBKi7bNkwnWNuVLFmiRJd7lMj4uBKiig',
  ENDPOINT: 'https://docs.google.com/forms/d/e/1FAIpQLSe8zv5uODhKTxpyRteBKi7bNkwnWNuVLFmiRJd7lMj4uBKiig/formResponse',
  ENTRIES: {
    TYPE: 'entry.2133046221',     // 種別（誤検知・バグ報告 / 機能要望 / 感想・その他）
    CONTEXT: 'entry.1478838505',  // 該当テキスト・再現状況
    MESSAGE: 'entry.1939564449'   // 内容・メッセージ
  },
  // ...
};
```

事前入力 URL（`.../viewform?usp=pp_url&entry.…=…`）の `/viewform` を `/formResponse` に置き換えた URL と、3つの `entry.数字` をそのまま使っています。送信は `fetch(..., { method: 'POST', mode: 'no-cors' })` で行い、Google フォームの画面へは移動しません。

## セキュリティ・プライバシー

- `index.html` と `aozora-guide.html` には次の Content Security Policy を設定しています。
  `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'`
- 外部への通信（`connect-src`）を禁止しており、入力内容がどこかへ送信されることはありません
- `aozora-feedback.html` だけは、Google フォームへ送信するために `connect-src https://docs.google.com` を許可しています（それ以外の外部通信は禁止）。チェッカー本体の `connect-src 'none'` は変更していません
- 解析処理・フォント・判定表はすべて 1 ファイルに含まれています

## ライセンス

このリポジトリのコードは [MIT License](LICENSE) の下で公開されています。

### フォント

- **Inter** — Copyright 2020 The Inter Project Authors (<https://github.com/rsms/inter>) / SIL Open Font License 1.1
- **IBM Plex Mono** — Copyright © 2017 IBM Corp. / SIL Open Font License 1.1

ライセンス全文は `fonts/OFL-Inter.txt` と `fonts/OFL-IBMPlexMono.txt` を参照してください。
