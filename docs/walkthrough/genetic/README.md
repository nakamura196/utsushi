# Transcribing a manuscript page by page: a walkthrough

[日本語](README.ja.md)

This guide follows one book from start to finish: you create the book, add pages from a library's IIIF
manifest, open a page, mark a passage on the image and type what it says. The example is
*Ms. fr. 225* of the Bibliothèque de Genève. The screenshots show the Japanese screen; the English names of
the buttons are given in the text.

Before you start you need:

- a GitHub account, signed in to the editor (the account menu at the top right);
- a repository prepared for this kind of work. Whoever runs your project sets it up once. Choose it in the
  repository list; a box above its files offers **Open the book view** (本の一覧を開く).

Everything you save is kept in that repository on GitHub, so nothing is lost when you close the browser.

## 1. The book list

![The empty book list](img/01-books-empty.png)

The first time, the list is empty. The three numbered steps say what comes next: create a book, add page
images, open a page and transcribe it. Click **Add book** (本を追加).

## 2. Describe the book

![The form for a new book](img/02-add-book.png)

- **IIIF manifest** (IIIF マニフェスト, optional): paste the manifest address given by the library. Then
  **Read title** (書名を読み込む) fills in the title from the manifest. A book without a manifest is fine too;
  you add its pages from image addresses or photos instead.
- **Title** (書名) is the only required field. **Holding institution** (所蔵機関) and **Shelfmark** (請求記号)
  are for your own reference.
- **Folder name** (フォルダ名) is suggested from the shelfmark. It is the book's folder in the repository and
  cannot be changed here later, so check it now.

Click **Create book** (本を作る).

## 3. The new book has no pages yet

![A book with no pages](img/03-book-no-pages.png)

The book page opens. Click **Add pages** (ページを追加).

## 4. Choose pages from the manifest

![Choosing images from the manifest](img/04-add-pages-manifest.png)

The dialog has three tabs: **From the IIIF manifest** (IIIF マニフェストから), **Image address**
(画像のアドレス) and **Upload a photo** (写真をアップロード). The book's manifest is already filled in and its
images are shown. Tick the images you want. Here we take images 12 and 13.

## 5. One photo, two pages

![Using both halves of each photo](img/05-add-pages-halves.png)

Each of these photos shows an open book: two pages side by side. Under **Use:** (使う範囲) choose
**both halves (two pages each)** (左右の両方). The line at the bottom now says 4 pages will be added: the left
and right half of each photo. Click **Add 4 pages** (4 ページを追加). All pages are saved to GitHub at once.

## 6. The pages of the book

![The book with four pages](img/06-book-pages.png)

The pages appear in order, numbered, with a 左 (left) or 右 (right) badge for halves. Click a page to start
transcribing it. Here we open page 2, the right half of image 12.

## 7. The editor

![The editor before any layer exists](img/07-editor-empty.png)

The page image is on the left. You can zoom with the buttons or the mouse wheel and drag to move around.
**Back to the book** (本に戻る) at the top left returns to the page list.

The panel on the right is for **layers**. A layer groups what was written at one stage: the first draft,
later corrections, another hand. A page needs at least one layer before you can mark anything on it. Click
**Add a layer** (レイヤーを追加).

## 8. Name the layer

![A layer named 最初の筆](img/08-layer-added.png)

Give the layer a name that says what it holds. Here it is 最初の筆 ("first hand"). Each layer gets its own
colour, which you can change. The top bar now shows **Unsaved changes** (保存していない変更があります):
nothing is on GitHub until you save.

## 9. Mark a passage on the image

![A rectangle around the heading](img/09-sign-drawn.png)

Choose **Rectangle** (矩形) in the toolbar and drag across the passage on the image, here the heading
"Chapitre II.". The new region appears in the layer's list on the right, and its details open below.
**Polygon** (多角形) and **Line** (線) work the same way for passages that are not rectangular.
**Undo** (元に戻す) takes back the last change.

## 10. Type what is written

![The text of the region](img/10-sign-text.png)

In **Text** (文字) type what you read: `Chapitre II.`. The list on the right shows the text at once.
**Tags** (タグ) and **Add a note** (注を足す) are there if you need them.

## 11. Save

![Saved](img/11-saved.png)

Click **Save** (保存) at the top right. When it says **Saved** (保存しました), the page is on GitHub, with
the layer, the region and its text. If you change your mind before saving, **Discard changes**
(変更を取り消す) goes back to the last saved state.

If someone else saved the same page while you had it open, the editor does not overwrite their work. It
says so and keeps your edits on the screen: copy what you need, then **Reload the page from GitHub**
(GitHub から読み込み直す).

---

The screenshots are taken automatically by `apps/editor/e2e/walkthrough.signed-in.spec.ts`; the file's header
says how to run it.
