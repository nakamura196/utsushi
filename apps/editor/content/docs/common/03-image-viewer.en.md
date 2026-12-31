# Image viewer

Every screen shows the page image in the same image viewer.

## Controls

- Zoom with the mouse wheel or a pinch. In the OCR correction screen, "Settings" can make the wheel move the image up and down instead.
- The + and - buttons zoom too. Hold one down to keep zooming until you let go.
- Drag to move the image.
- Rotate the image with the rotate buttons.
- Show the image full screen with the full-page button.

## Where the image comes from

A page image can be an IIIF image or an ordinary image (JPEG and so on).
In a TEI file, write the image address in the `facs` attribute of `pb`, or in a `graphic` element inside `facsimile`.
Without an image address, the image viewer is not available for that page.
