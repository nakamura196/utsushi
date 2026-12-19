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
    id: 'new-screen',
    date: '2026-12-19',
    title: {
      ja: 'OCR 校正の画面を変えました。複数のページをまとめて読み直せます',
      en: 'A new OCR correction screen, and several pages read again in one go',
    },
    body: {
      ja: [
        '画面の上にあったボタンを、左端の列にまとめました。保存、本の一覧、OCR、ファイルの読み込みとダウンロード、文字の大きさなどの設定は、すべて左端にあります。ボタンの移った先の一覧は、次のページにあります: https://utsushi.ldas.jp/ja/docs/modes/ocr/new-screen',
        '複数のページを、選んだ OCR でまとめて読み直せるようになりました。「音釋」などの文字があるページだけを選ぶこともできます。いまの本文と読んだ結果を見比べてから、差し替えるページを決めます。',
        'ページ全体の OCR で、元の行が残ったまま新しい行が足されていた点を直しました。いまは、読んだ結果に差し替わります。',
        '保存していない編集があると「未保存」と出ます。そのままほかのページへ移ろうとすると、確認が出ます。',
      ],
      en: [
        'The buttons at the top of the screen are now in a column at the left edge: saving, the book list, OCR, opening and downloading files, and settings such as text size. This page lists where each button went: https://utsushi.ldas.jp/en/docs/modes/ocr/new-screen',
        'Several pages can be read again with the OCR engine you choose. You can also select only the pages that contain some text, such as 音釋. You compare the present text with the result before deciding which pages to replace.',
        'OCR of a whole page used to keep the old lines and add the new ones after them. The result now replaces them.',
        'Unsaved edits are marked on the save button, and leaving the page asks you to confirm.',
      ],
    },
    image: {
      src: '/guide/new-screen/book-compare.webp',
      alt: {
        ja: 'まとめて読み直した結果を、いまの本文と画像で見比べているところ',
        en: 'Comparing the result of reading several pages again with the present text and the image',
      },
    },
  },
  {
    id: 'tonggu-ocr',
    date: '2026-12-18',
    title: {
      ja: 'OCR エンジンに TongGuOCR（漢籍・写本）を加えました（Local OCR アプリから）',
      en: 'TongGuOCR (classical Chinese) is now one of the OCR engines, served by the Local OCR app',
    },
    body: {
      ja: [
        '漢籍や写本向けの TongGuOCR で、枠ごとにも、ページ全体や選んだ範囲でも読めるようになりました。PaddleOCR-VL とは別系統の道具なので、読みを見比べるときに役立ちます。読み取りはお使いのパソコンの中で行われ、画像は外に出ません。',
        '使い方: (1) Local OCR（https://lo.ldas.jp）を 0.1.14 以降にして、設定画面で TongGuOCR を取得します。(2) 設定の「ほかの道具から使えるようにする」をオンにします。「許可する相手」に https://utsushi.ldas.jp が無ければ足してください。(3) このエディタの OCR エンジンで「TongGuOCR」を選びます。',
        'TongGuOCR は文字だけを返し、行の位置を返しません。そのため、ページ全体や範囲を読むときは、PaddleOCR-VL（取得していなければ NDL古典籍OCR）でも同じ画像を読み、似た行の枠を付けています。枠を付けられなかった行と、読み飛ばしたかもしれない行は、反映する前の画面でお知らせします。画像と見比べてお使いください。',
        '画面と動画で見る手順と、すぐに試せる見本があります: https://utsushi.ldas.jp/ja/docs/modes/ocr/tonggu-ocr',
      ],
      en: [
        'You can now read a region, a whole page or a selected range with TongGuOCR, an engine for classical Chinese books and manuscripts. It is unrelated to PaddleOCR-VL, which makes it useful as a second opinion. It runs on your own computer and the image never leaves it.',
        'How: (1) Update Local OCR (https://lo.ldas.jp) to 0.1.14 or later and download TongGuOCR in its settings. (2) Turn on "Let other tools use this", and add https://utsushi.ldas.jp to the allowed origins if it is not there. (3) Choose "TongGuOCR" as the OCR engine in this editor.',
        'TongGuOCR returns text without positions. For a page or a range, the same image is therefore also read with PaddleOCR-VL (or NDL Koten OCR if you have not downloaded it), and each line takes the region of the line that reads most alike. Lines left without a region, and lines that may have been skipped, are listed before you apply the result. Please compare them with the image.',
        'Steps with screenshots, a video and a sample to try: https://utsushi.ldas.jp/en/docs/modes/ocr/tonggu-ocr',
      ],
    },
  },
  {
    id: 'canvas-list',
    date: '2026-12-06',
    title: {
      ja: 'ページ一覧が使えるようになりました。状態と担当者を、ページごとに決められます',
      en: 'A page list for each book: status and assignee can now be set page by page',
    },
    body: {
      ja: [
        '本ごとに、そのページ（画像）が 1 行ずつ並ぶページ一覧が開けます。1 ファイル 1 冊の本（翻刻）では本の一覧の題名の横の「ページ一覧」から、草稿の本では本を選ぶと開きます（函冊の番号を押すと、これまでどおり編集画面が開きます）。各ページの状態・担当者・最終変更が見え、状態や担当者で絞り込めます。行にチェックを付けて（Shift を押しながらで範囲選択）、担当者や状態をまとめて 1 回の保存で変えられます。行を押すと、そのページで編集画面が開きます。続きの位置があれば「続き」のボタンも出ます。',
        '1 ファイル 1 冊の本（翻刻）では、ページごとの状態と担当者を、TEI のヘッダーの変更履歴に「どのページについての記録か」（change の target）を付けて残します。target の無い記録は、これまでどおり本全体のものとして読むので、今ある TEI は書き換えずにそのまま使えます。ページに xml:id が無いときは、そのページだけは 1 ページずつ変えられません（本全体の変更はできます）。',
        '本の一覧には、全ページが同じならその状態と担当者、違うときは状態ごとの数と「複数」が出ます。一覧から担当者を割り当てるのは、これまでどおり本全体です。翻刻の編集画面のヘッダーの状態・担当者も、これまでどおり本全体のもので、選ぶと全ページがその値になります（ページごとに違うときは「ページごとに異なる」「複数」と出ます）。草稿（ページごとのファイル）の本では、本の画面に「表」と「サムネイル」の切り替えが付き、表が最初の表示です。ページ一覧の CSV も出せます。',
        '索引（books-index.json）には、ページごとに違う本にだけ、状態ごとの数と担当者の一覧が加わります。古い索引もそのまま表示できます。',
      ],
      en: [
        'Each book now has a page list: one row per page (image) of the book. For books with one file per book (transcription) it opens from "Pages" next to the title in the book list (the shelf number still opens the editor); for genetic books, from the book itself. Each row shows the page’s status, assignee and last change. Rows can be filtered by status and assignee. Tick rows (Shift-click ticks a range) and change the assignee and/or the status of all of them in one commit. A click on a row opens the editor at that page, and a "Continue" button appears when a place is remembered.',
        'For books with one file per book (transcription), the status and assignee of a page are kept in the TEI header’s change history with a record of which pages it is about (the change element’s target). A record without a target is still read as being about the whole book, so existing TEI files are used as they are. A page without an xml:id cannot be changed one by one (the whole book still can).',
        'The book list shows the status and assignee when every page is the same, and otherwise the number of pages per status and "several". Assigning from the book list still means the whole book. In the transcription editor, the status and assignee in the header are still those of the whole book, and choosing one sets every page ("Differs by page" / "several" appear when pages differ). For page-per-file (genetic) books, the book screen gets a "Table / Thumbnails" switch, and the table comes first. The page list can also be downloaded as CSV.',
        'In the index (books-index.json), only books whose pages differ get the counts per status and the list of assignees. Older indexes are shown as before.',
      ],
    },
  },
  {
    id: 'workflow-genetic',
    date: '2026-12-06',
    title: {
      ja: '草稿（ページごとのファイル）の本でも、続きの位置と担当者が使えるようになりました',
      en: 'Continue-where-you-stopped and assignees now also work for page-per-file books',
    },
    body: {
      ja: [
        'ページごとにファイルがある本（草稿の編集画面）でも、本を開くと「N ページ目から続ける」が出て、本の一覧には「続き」のリンクが付きます。続きの位置は、これまでと同じくこのブラウザの中だけに記憶します。',
        'リポジトリの設定ファイルに "assignment": true があれば、ページごとに担当者を決められます。編集画面では今開いているページを、本の画面では複数のページにチェックを付けてまとめて（1 回のコミットで）割り当てます。担当者はそのページの TEI に履歴として記録され、book.json は変わりません。',
        '本の一覧には、全ページが同じ担当者ならその名前、違うときは「複数」と出ます。CSV にはページごとに担当者の列が付きます。設定ファイルに書かなければ、これまでと何も変わりません。',
      ],
      en: [
        'For books with one file per page (the genetic editor), opening a book now offers "Continue from page N", and the book list gets a "Continue" link. As before, the place is remembered in this browser only.',
        'With "assignment": true in the repository settings file, each page can be assigned to someone: the page you have open in the editor, or several ticked pages on the book screen at once (one commit). The assignee is recorded as a history in that page’s TEI; book.json is not changed.',
        'The book list shows the name when every page has the same assignee, and "several" otherwise. The CSV gets an assignee column per page. Without the setting, nothing changes.',
      ],
    },
  },
  {
    id: 'assignee',
    date: '2026-12-06',
    title: {
      ja: '本ごとに担当者を決められるようになりました（設定すると使えます）',
      en: 'Books can be assigned to someone (switch on in the settings)',
    },
    body: {
      ja: [
        'リポジトリの設定ファイルに "assignment": true を足すと、本ごとに担当者を決められます。足さなければ、これまでと何も変わりません。',
        '本の画面では状態の横で選び、本の一覧では複数の本にチェックを付けてまとめて割り当てられます（1 回のコミットで保存します）。選べるのはリポジトリの共同作業者か、自由に入力した名前です。',
        '一覧には「担当者」の列と絞り込み、CSV には assignee の列が付きます。担当者は、状態と同じく履歴として TEI に記録され、状態の変更とは互いに影響しません。',
        '一覧に出すには、索引を作り直す必要があります（pnpm books-index）。',
      ],
      en: [
        'Add "assignment": true to the repository settings file and each book can be assigned to someone. Without it nothing changes.',
        'On the book screen pick the assignee next to the status; in the book list tick several books and assign them together (saved in one commit). You can choose a collaborator of the repository or type any name.',
        'The list gets an "Assignee" column and a filter, and the CSV gets an assignee column. Like the status, the assignee is kept as a history in the TEI, and the two do not affect each other.',
        'To see it in the list, build the index again (pnpm books-index).',
      ],
    },
  },
  {
    id: 'bookmark',
    date: '2026-12-06',
    title: {
      ja: '前に作業していたページから続けられるようになりました',
      en: 'Continue from the page where you stopped',
    },
    body: {
      ja: [
        '本を開くと、前に作業していたページから続ける「N ページ目から続ける」ボタンが出ます。押したときだけそのページに移ります。ページを指定したリンクは、そのとおりに開きます。',
        'OCR の本の一覧には、作業したことのある本の横に「続き」のリンクが出ます。',
        '続きの位置は、このブラウザの中だけに記憶します。GitHub には保存しないので、ほかの人には見えず、別のパソコンには移りません。',
      ],
      en: [
        'When you open a book, a button "Continue from page N" offers to go back to where you stopped. It moves only when you press it, and a link that names a page opens as written.',
        'In the OCR book list, a "Continue" link appears next to books you have worked on.',
        'The place is remembered in this browser only. It is not saved to GitHub, so other people do not see it and it does not move to another computer.',
      ],
    },
  },
  {
    id: 'status-history',
    date: '2026-12-05',
    title: {
      ja: '状態の変更が履歴として残り、「完了」にした人が見えるようになりました',
      en: 'Status changes are now kept as a history',
    },
    body: {
      ja: [
        'これまでは、状態を変えると、前の変更の記録が置き換えられていました。今回から、変更のたびに記録が 1 件ずつ足され、前の記録も残ります。',
        'そのため、校正した人が「作業完了」にしたあと、確認する人が「確認済」にしても、「作業完了」にした人と日時が見られます。本の画面の状態の横にある「履歴」を押すと、これまでの変更が新しい順に並びます。',
        'リポジトリの設定で、ある状態に「credit」を付けると（任意）、本の一覧にその状態の担当者と日付の列が増え、その人での絞り込みや、CSV への書き出しもできます。',
        '一覧にこれを出すには、索引を作り直す必要があります（pnpm books-index）。',
      ],
      en: [
        'Until now, changing a status replaced the record of the previous change. From now on every change adds one record and the earlier ones stay.',
        'So when a corrector sets a book to "Work done" and a lead then sets it to "Checked", you can still see who set "Work done" and when. The "History" button next to the status on the book screen lists all changes, newest first.',
        'If you give one status "credit" in the repository settings (optional), the book list gets a column with who set that status and the date, a filter by that person, and the same columns in the CSV.',
        'To see this in the list, build the index again (pnpm books-index).',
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
