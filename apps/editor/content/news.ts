// User-facing announcements shown on /[locale]/news ("お知らせ"). Written in
// plain language for editors, NOT a mirror of CHANGELOG.md — that file stays
// technical (PR links, maintainer notes) and lives on GitHub only. When a
// release is worth announcing, add an entry here with the demo GIF recorded
// via the e2e pipeline (see CHANGELOG.md for how).

type Localized = { ja: string; en: string }

export interface NewsEntry {
  id: string
  /** ISO date, shown as-is to avoid locale/timezone ambiguity. */
  date: string
  title: Localized
  /** Paragraphs. */
  body: { ja: string[]; en: string[] }
  /** Path under public/, e.g. /changelog/foo.gif */
  image?: { src: string; alt: Localized }
}

export const NEWS: NewsEntry[] = [
  {
    id: 'status-history',
    date: '2026-12-05',
    title: {
      ja: '状態の変更が履歴として残り、「作業完了にした人」が一覧に出るようになりました',
      en: 'Status changes are now kept as a history, and the list can show who finished each book',
    },
    body: {
      ja: [
        '本や頁の状態を変えるたびに、誰がいつ何にしたかの記録が 1 つずつ増えるようになりました。これまでは、最後の 1 回だけが残っていました。別の人が確認して状態を変えても、先に作業した人の記録は消えません。',
        '本の状態を選ぶ欄（OCR の校正）と、頁の状態を選ぶ欄（生成論的編集）の隣に、履歴のボタンが付きました。押すと、変更の一覧が新しい順に開きます。',
        'リポジトリの設定ファイルで、ある状態に「"credit": true」を付けると、OCR の本の一覧に、その状態にした最後の人と日時の列が増えます。その人で絞り込むこともできます。「作業完了」にした人を、確認のあとでも確かめたいときに使えます。CSV にも、状態ごとに誰がいつ設定したかの列が入ります。',
        '一覧にこの列を出すには、索引（books-index.json）の作り直しが必要です。作り直すまでは「—」と表示されます。これまでの記録は、最後の 1 回の分だけが履歴に入っています。',
      ],
      en: [
        'Each time the status of a book or page changes, one more record is added: who set it to what, and when. Until now only the last one was kept. When someone else checks a book and changes the status, the record of the person who did the work stays.',
        'A history button now sits next to the status selector (OCR proofreading, for books) and the page status selector (genetic edition). It opens the list of changes, newest first.',
        'If your settings file marks a status with "credit": true, the OCR book list gets a column with who set that status last and when, and can be filtered by that person. Use it to see who marked a book Done even after it has been checked. The CSV also gets a who and when column pair for each status.',
        'To show this column, the index (books-index.json) has to be built again; until then it shows "—". For earlier changes, only the last one is in the history.',
      ],
    },
  },
  {
    id: 'renamed-utsushi',
    date: '2026-12-05',
    title: {
      ja: '名前を「Utsushi（写し）」に改め、アドレスが utsushi.ldas.jp になりました',
      en: 'Renamed to Utsushi, now at utsushi.ldas.jp',
    },
    body: {
      ja: [
        'これまで「TEI/OCR Editor」と呼んでいたこのエディタの名前を、「Utsushi（写し）」に改めました。OCR の校正のほかに、生成論的編集や本の一覧など、いくつかの使い方ができるようになったためです。「写し」は、原本から文字を写し取ることを表しています。',
        '新しいアドレスは https://utsushi.ldas.jp です。これまでのアドレス（https://tei-editor.ldas.jp）を開いても、同じページに自動で移ります。ブックマークはそのまま使えますが、新しいアドレスに付け直していただけると確実です。',
        '新しいアドレスでは、はじめに GitHub でのログインをもう一度お願いすることがあります。',
        '画面の配置や文字の大きさなどの表示の設定は、ブラウザがアドレスごとに覚えています。そのため、新しいアドレスで一度設定し直していただく必要があるかもしれません。',
        'Local OCR アプリで PaddleOCR-VL の読み取りをお使いの方は、Local OCR の設定の「許可する相手」に https://utsushi.ldas.jp を足してください。次の版の Local OCR では、この手順は要らなくなります。',
      ],
      en: [
        'This editor, formerly called "TEI/OCR Editor", is now named Utsushi (写し, "a copy made by hand"). Besides OCR proofreading it now has other modes, such as genetic edition and the book list.',
        'The new address is https://utsushi.ldas.jp. The old address (https://tei-editor.ldas.jp) sends you to the same page automatically, so bookmarks keep working, but we recommend updating them.',
        'You may be asked to sign in with GitHub again on the new address.',
        'Display preferences such as layout and text size are stored by your browser per address, so you may need to set them again on the new address.',
        'If you use PaddleOCR-VL through the Local OCR app, add https://utsushi.ldas.jp to "Allowed origins" in its settings. The next version of Local OCR will not need this step.',
      ],
    },
  },
  {
    id: 'book-list-status',
    date: '2026-12-04',
    title: {
      ja: '本ごとの一覧で、校正の進み具合と状態が見られるようになりました',
      en: 'A book list with progress and status for each book',
    },
    body: {
      ja: [
        '1 冊を 1 つの TEI ファイルにしているリポジトリで、本の一覧が使えるようになりました。GitHub のファイル一覧でリポジトリを選び、「本の一覧を開く」を押すと開きます。',
        '一覧には、何冊中何冊が校正済みかと、本ごとの状態（未設定・未着手・作業中・完了）が並びます。状態で絞り込んだり、番号や題名で探したりできます。',
        '状態は、本を開いた画面の上にある「本の状態」で選びます。選ぶとその場で GitHub に保存されます。',
        '最後に状態を変えた人と日時も表示します。「状態の変更が新しい順」に並べ替えると、最近動いた本から確かめられます。記録は今回からの変更が対象で、それより前の分は「—」と表示されます。',
      ],
      en: [
        'Repositories that keep one book in one TEI file now have a book list. On the GitHub page, pick the repository and press "Open the book view".',
        'The list shows how many books are done and each book\'s status (Not set, Not started, In progress, Done). You can filter by status and search by shelf number or title.',
        'Set the status with "Book status" at the top of the editor when a book is open. It is saved to GitHub at once.',
        'The list also shows who last changed the status, and when. Sort by "Recently changed status first" to see the latest activity. Only changes from now on are recorded; earlier ones show "—".',
      ],
    },
  },
  {
    id: 'paddle-local-ocr-app',
    date: '2026-09-25',
    title: {
      ja: '選んだ枠を PaddleOCR-VL で読み直せます（Local OCR アプリから）',
      en: 'Re-read a selected region with PaddleOCR-VL, served by the Local OCR app',
    },
    body: {
      ja: [
        '画像の上で選んだ枠（1 行分など）だけを、PaddleOCR-VL で読み直せます。読み取りはお使いのパソコンの中で行われ、画像は外に出ません。',
        '使い方: (1) Local OCR（https://lo.ldas.jp）を入れて開き、設定の「ほかの道具から使えるようにする」をオンにします。(2) このエディタの OCR エンジンで「PaddleOCR-VL（このパソコンで実行）」を選びます。(3) 枠を選ぶか「領域を追加」で描き、「この領域に OCR を実行」を押すと、その行の文字が読み直した結果に置き換わります。',
        'PaddleOCR-VL は 1 行ずつ読む道具なので、ページ全体の OCR には使えません。枠を作るところは NDL古典籍OCR で行ってください。',
        'これまでの起動用ファイル（zip）も、引き続きお使いいただけます。',
      ],
      en: [
        'You can now re-read just the region you select on the image (a single line, say) with PaddleOCR-VL. It runs on your own computer and the image never leaves it.',
        'How: (1) Install and open Local OCR (https://lo.ldas.jp) and turn on "Let other tools use this" in its settings. (2) In this editor, choose "PaddleOCR-VL (runs on this computer)" as the OCR engine. (3) Select a region, or draw one with "Add region", and press "Run OCR on this region". The line text is replaced with the new reading.',
        'PaddleOCR-VL reads one line at a time, so it cannot do full-page OCR. Create the regions with NDL Koten OCR first.',
        'The older launcher (zip) still works.',
      ],
    },
  },
  {
    id: 'file-list-beyond-1000',
    date: '2026-09-19',
    title: {
      ja: 'ファイルが 1,000 件を超えるフォルダで、途中までしか一覧に出ていませんでした',
      en: 'Folders with more than 1,000 files were listed only up to the 1,000th',
    },
    body: {
      ja: [
        'ファイルの一覧が、フォルダの先頭から 1,000 件目で止まっていました。1,001 件目から後ろのファイルは、一覧をどれだけ下までたどっても出てきませんでした。',
        'GitHub からフォルダの中身を受け取る際、一度に受け取れるのが 1,000 件までで、それを超えた分は何も言わずに省かれていたためです。省かれたことに気づけない形だったので、一覧が全部だと見えていました。',
        '1,000 件を超えるフォルダでは、別の受け取り方に切り替えるよう直しました。これまで開けなかったファイルも、一覧から開けます。',
        'なお、ファイル名の一部を検索欄に入れて探す方法は以前から使えます。件数の多いフォルダでは、こちらのほうが早く目的のファイルに着きます。',
      ],
      en: [
        'File listings stopped at the 1,000th entry in a folder. Anything after that never appeared, no matter how far you scrolled.',
        'GitHub returns at most 1,000 entries per folder and drops the rest silently, so the truncated list looked complete.',
        'Folders holding more than 1,000 files now use a different call that returns every entry, so the previously hidden files can be opened from the list.',
        'Searching by part of a file name has always worked and was never affected. On large folders it is still the quickest way to reach a file.',
      ],
    },
  },
  {
    id: 'add-zone-insert-at-selection',
    date: '2026-06-11',
    title: {
      ja: '「領域を追加」で、翻刻行が選択中の行のすぐ後ろに入るようになりました',
      en: 'New regions now insert their line right after the selected line',
    },
    body: {
      ja: [
        'これまで、新しい領域を描くと翻刻行は常にリストの末尾に追加されていたため、行数の多いページでは該当箇所まで戻る手間がありました。',
        '今回から、直前に操作していた行(クリックした行・画像上で選択した矩形の行・直前に追加した行)のすぐ後ろに挿入されます。連続して領域を描くと、描いた順番どおりに行が並びます。何も選択していない場合は、これまでどおり末尾に追加されます。',
      ],
      en: [
        'Previously, drawing a new region always appended its transcription line at the end of the list, which meant scrolling back on long pages.',
        'New lines are now inserted right after the line you last worked at (the clicked line, the line of the selected rectangle, or the line you just created). Consecutive regions keep their drawing order. With nothing selected, lines are appended at the end as before.',
      ],
    },
    image: {
      src: '/changelog/add-zone-insert-demo.gif',
      alt: {
        ja: '領域を追加すると選択中の行のすぐ後ろに翻刻行が挿入されるデモ',
        en: 'Demo: a new region inserts its line right after the selected line',
      },
    },
  },
  {
    id: 'zone-label-placement',
    date: '2026-06-03',
    title: {
      ja: '画像上の領域番号ラベルが、本文に重ならない位置に表示されるようになりました',
      en: 'Region number labels no longer overlap the text on the image',
    },
    body: {
      ja: [
        '領域の「#N」ラベルは、矩形の向きに応じて表示位置が変わります。縦長の矩形(縦書きの列)では上に、横長の矩形(横書きの行)では左に表示されます。また、領域を削除したとき画像上の矩形が残ることがある不具合を修正しました。',
      ],
      en: [
        'The "#N" label is now placed by the rectangle\'s orientation: above tall rectangles (vertical columns) and to the left of wide ones (horizontal lines). Also fixed deleted regions occasionally leaving their rectangle on the image.',
      ],
    },
  },
  {
    id: 'unified-zone-line-model',
    date: '2026-06-03',
    title: {
      ja: 'すべての領域が翻刻リストの行として表示されるようになりました',
      en: 'Every region now appears as a row in the transcription list',
    },
    body: {
      ja: [
        '領域一覧の列を廃止し、画像上のすべての領域が翻刻テキストの 1 行として表示されます。まだ翻刻されていない領域は空行として表示され、その場で入力するか OCR で埋められます。未翻刻の領域は画像上で赤くハイライトされます。',
      ],
      en: [
        'The separate zones column is gone: every region on the image is a row in the transcription list. Untranscribed regions show as empty lines you can fill in place by typing or OCR, and are highlighted in red on the image.',
      ],
    },
  },
  {
    id: 'client-side-ocr',
    date: '2026-06-02',
    title: {
      ja: 'ブラウザ内 OCR(領域単位・ページ全体)を搭載しました',
      en: 'In-browser OCR (per region and full page)',
    },
    body: {
      ja: [
        'サーバーに画像を送らず、ブラウザの中だけで OCR を実行できるようになりました。領域 1 つだけの認識と、ページ全体からの領域検出+認識の両方に対応し、エンジンは切り替えられます。',
      ],
      en: [
        'OCR now runs entirely in your browser — no image leaves your machine. Recognize a single region or detect-and-recognize a whole page, with switchable engines.',
      ],
    },
  },
]
