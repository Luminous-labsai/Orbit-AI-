import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImagePromptHintForAspectRatio,
  createCanvasTextLayer,
  createImageMarkPin,
  DESIGN_VIEW_STARTERS,
  DESIGN_ZOOM_LEVELS,
  formatPinsForServerInstruction,
  getDesignZoomScale,
  IMAGE_STYLE_PRESETS,
  insertPinReferenceInPrompt,
  isImageDesignPrompt,
  removeCanvasTextLayer,
  updateCanvasTextLayer,
} from './canvasDesign.ts';

test('isImageDesignPrompt identifies image & design generation prompts accurately without catching code or slides', () => {
  assert.equal(isImageDesignPrompt('Generate an image of a solar orbit poster'), true);
  assert.equal(isImageDesignPrompt('Design a vibrant SaaS launch social ad graphic'), true);
  assert.equal(isImageDesignPrompt('Illustrate a minimalist Japanese restaurant menu card'), true);
  assert.equal(isImageDesignPrompt('Write a Python script to parse CSV logs'), false);
  assert.equal(isImageDesignPrompt('Create a 6-slide executive pitch deck for Q3'), false);
  assert.equal(isImageDesignPrompt('Compare Notion vs Linear in a pricing table'), false);
  assert.equal(isImageDesignPrompt('hey how is it going?'), false);
});

test('DESIGN_VIEW_STARTERS, IMAGE_STYLE_PRESETS, and zoom levels expose rich artwork thumbnails', () => {
  assert.equal(DESIGN_VIEW_STARTERS.length, 6);
  assert.equal(IMAGE_STYLE_PRESETS.length, 3);
  for (const starter of DESIGN_VIEW_STARTERS) {
    assert.ok(starter.title.length > 0);
    assert.ok(starter.category.length > 0);
    assert.ok(starter.prompt.length > 20);
    assert.match(starter.thumbnailSvg, /^<svg[\s\S]+<\/svg>$/);
  }
  assert.deepEqual([...DESIGN_ZOOM_LEVELS], ['fit', 75, 100, 125]);
  assert.equal(getDesignZoomScale('fit'), null);
  assert.equal(getDesignZoomScale(125), 1.25);
});

test('createImageMarkPin increments pin numbers, clamps coordinates, and inserts inline tokens cleanly', () => {
  const p1 = createImageMarkPin({
    existingMarks: [],
    xPercent: 105.4,
    yPercent: 42.36,
    sourceSlot: 'primary',
    cropDataUrl: 'data:image/png;base64,AAA',
  });
  assert.equal(p1.number, 1);
  assert.equal(p1.xPercent, 98);
  assert.equal(p1.yPercent, 42.4);

  const p2 = createImageMarkPin({
    existingMarks: [p1],
    xPercent: 18,
    yPercent: 77,
    sourceSlot: 'secondary',
  });
  assert.equal(p2.number, 2);

  assert.equal(insertPinReferenceInPrompt('', 1), 'Edit #1: ');
  assert.equal(insertPinReferenceInPrompt('Change the background at', 2), 'Change the background at #2 ');
  assert.equal(insertPinReferenceInPrompt('Change #1 into #2', 1), 'Change #1 into #2');

  const formatted = formatPinsForServerInstruction([p1, p2]);
  assert.match(formatted, /Pin #1 on Primary Canvas Image/);
  assert.match(formatted, /Pin #2 on Reference Image/);
});

test('CanvasTextLayer CRUD updates and removes layers safely', () => {
  const l1 = createCanvasTextLayer({ text: 'Orbit 2026', xPercent: 25, yPercent: 80 });
  const l2 = createCanvasTextLayer({ text: 'Launch Keynote' });
  const list = [l1, l2];

  const updated = updateCanvasTextLayer(list, l1.id, { fontSize: 36, color: '#0F766E' });
  assert.equal(updated[0].fontSize, 36);
  assert.equal(updated[0].color, '#0F766E');
  assert.equal(updated[1].text, 'Launch Keynote');

  const trimmed = removeCanvasTextLayer(updated, l1.id);
  assert.equal(trimmed.length, 1);
  assert.equal(trimmed[0].id, l2.id);

  const dims169 = buildImagePromptHintForAspectRatio('16:9');
  assert.equal(dims169.width, 1344);
  assert.equal(dims169.height, 768);
});
