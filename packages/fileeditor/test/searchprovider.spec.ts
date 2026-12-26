// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import type { YFile } from '@jupyter/ydoc';
import { FileEditorSearchProvider } from '@jupyterlab/fileeditor';
import {
  CodeMirrorEditorFactory,
  CodeMirrorMimeTypeService,
  EditorExtensionRegistry,
  EditorLanguageRegistry,
  ybinding
} from '@jupyterlab/codemirror';
import type { DocumentRegistry } from '@jupyterlab/docregistry';
import { Context, TextModelFactory } from '@jupyterlab/docregistry';
import {
  SearchDocumentModel,
  SearchDocumentView
} from '@jupyterlab/documentsearch';
import { FileEditor } from '@jupyterlab/fileeditor';
import type { ServiceManager } from '@jupyterlab/services';
import { ServiceManagerMock } from '@jupyterlab/services/lib/testutils';
import { framePromise, signalToPromise } from '@jupyterlab/testing';
import { UUID } from '@lumino/coreutils';
import { Widget } from '@lumino/widgets';
import { MainAreaWidget } from '@jupyterlab/apputils';

describe('@jupyterlab/fileeditor', () => {
  const modelFactory = new TextModelFactory();
  const languages = (() => {
    const registry = new EditorLanguageRegistry();
    EditorLanguageRegistry.getDefaultLanguages()
      .filter(language => ['Python'].includes(language.name))
      .forEach(language => {
        registry.addLanguage(language);
      });
    return registry;
  })();
  const extensions = (() => {
    const registry = new EditorExtensionRegistry();
    registry.addExtension({
      name: 'binding',
      factory: ({ model }) => {
        return EditorExtensionRegistry.createImmutableExtension(
          ybinding({
            ytext: (model.sharedModel as any).ysource,
            undoManager: (model.sharedModel as any).undoManager ?? undefined
          })
        );
      }
    });

    return registry;
  })();
  const factoryService = new CodeMirrorEditorFactory({ extensions, languages });
  const mimeTypeService = new CodeMirrorMimeTypeService(languages);
  let context: Context<DocumentRegistry.ICodeModel>;
  let manager: ServiceManager.IManager;

  beforeAll(() => {
    manager = new ServiceManagerMock();
    return manager.ready;
  });

  describe('FileEditorSearchProvider', () => {
    let widget: FileEditor;
    let provider: FileEditorSearchProvider;

    beforeEach(async () => {
      const path = UUID.uuid4() + '.py';
      context = new Context({ manager, factory: modelFactory, path });
      widget = new FileEditor({
        factory: options => factoryService.newDocumentEditor(options),
        mimeTypeService,
        context
      });
      provider = new FileEditorSearchProvider(
        new MainAreaWidget({ content: widget })
      );
      await context.initialize(true);
      await context.ready;
      widget.context.model.fromString('test test\ntest');
    });

    afterEach(() => {
      widget.dispose();
    });

    /**
     * Text of the editor line which holds the current match, if any.
     */
    const markedLine = () =>
      widget.node.querySelector('.jp-current-match')?.closest('.cm-line')
        ?.textContent ?? null;

    describe('#startQuery()', () => {
      it('should mark the first match when every match is before the cursor', async () => {
        widget.editor.setCursorPosition({ line: 1, column: 4 });
        await provider.startQuery(/test/, undefined);
        expect(provider.currentMatchIndex).toBe(0);
        expect(markedLine()).toBe('test test');
        await provider.endQuery();
      });
    });

    describe('#matchesCount', () => {
      it('should return number of matches', async () => {
        await provider.startQuery(/test/, undefined);
        expect(provider.matchesCount).toBe(3);
        await provider.startQuery(/t/, undefined);
        expect(provider.matchesCount).toBe(6);
      });
    });

    describe('#highlightNext()', () => {
      it('should highlight next match', async () => {
        await provider.startQuery(/test/, undefined);
        expect(provider.currentMatchIndex).toBe(0);
        await provider.highlightNext();
        expect(provider.currentMatchIndex).toBe(1);
        await provider.highlightNext();
        expect(provider.currentMatchIndex).toBe(2);
        await provider.endQuery();
      });

      it('should find multi-line matches', async () => {
        await provider.startQuery(/est\nte/, undefined);
        await provider.highlightNext();
        expect(provider.currentMatchIndex).toBe(0);
        await provider.endQuery();
      });

      it('should not focus the editor', async () => {
        await provider.startQuery(/test/, undefined);
        await provider.highlightNext();
        expect(widget.editor.hasFocus()).toBe(false);
      });

      it('should loop back to first match', async () => {
        widget.editor.setCursorPosition({ line: 1, column: 0 });
        await provider.startQuery(/test/, undefined);
        expect(provider.currentMatchIndex).toBe(2);
        await provider.highlightNext();
        expect(provider.currentMatchIndex).toBe(0);
        expect(markedLine()).toBe('test test');
        await provider.endQuery();
      });

      it('should do nothing if the document is empty', async () => {
        widget.context.model.fromString('');
        await provider.startQuery(/test/, undefined);
        await provider.highlightNext();
        expect(provider.currentMatchIndex).toBe(null);
        await provider.endQuery();
      });
    });

    describe('#highlightPrevious()', () => {
      it('should highlight previous match', async () => {
        widget.editor.setCursorPosition({ line: 1, column: 0 });
        await provider.startQuery(/tes/, undefined);
        expect(provider.currentMatchIndex).toBe(2);
        expect(widget.editor.getCursorPosition().line).toBe(1);
        await provider.highlightPrevious();
        expect(provider.currentMatchIndex).toBe(1);
        await provider.highlightPrevious();
        expect(provider.currentMatchIndex).toBe(0);
        await provider.endQuery();
      });

      it('should loop back to last match', async () => {
        await provider.startQuery(/test/, undefined);
        expect(provider.currentMatchIndex).toBe(0);
        await provider.highlightPrevious();
        expect(provider.currentMatchIndex).toBe(2);
        expect(markedLine()).toBe('test');
        await provider.endQuery();
      });
    });

    describe('#replaceCurrentMatch()', () => {
      it('should replace highlighted match when editor is blurred', async () => {
        widget.editor.setCursorPosition({ line: 1, column: 0 });
        await provider.startQuery(/tes/, undefined);
        expect(provider.currentMatchIndex).toBe(2);
        await provider.replaceCurrentMatch('bar');
        expect(widget.context.model.toString()).toBe('test test\nbart');
        await provider.endQuery();
      });

      it('should replace first match when editor is blurred', async () => {
        await provider.startQuery(/tes/, undefined);
        expect(provider.currentMatchIndex).toBe(0);
        await provider.replaceCurrentMatch('bar');
        expect(widget.context.model.toString()).toBe('bart test\ntest');
        await provider.endQuery();
      });

      it('should replace first match when editor is focused', async () => {
        widget.editor.focus();
        await provider.startQuery(/tes/, undefined);
        expect(provider.currentMatchIndex).toBe(0);
        await provider.replaceCurrentMatch('bar');
        expect(widget.context.model.toString()).toBe('bart test\ntest');
        await provider.endQuery();
      });
    });

    describe('#replaceAllMatches()', () => {
      it('should replace all matches', async () => {
        await provider.startQuery(/test/, undefined);
        await provider.replaceAllMatches('bar');
        expect(widget.context.model.toString()).toBe('bar bar\nbar');
        await provider.endQuery();
      });
    });

    describe('#stateChanged', () => {
      let model: SearchDocumentModel;
      let view: SearchDocumentView;

      const counter = () =>
        view.node.querySelector('.jp-DocumentSearch-index-counter')
          ?.textContent;

      const sharedModel = () => widget.context.model.sharedModel as YFile;

      const undoManager = () => sharedModel().undoManager;

      const rendered = async (): Promise<void> => {
        await framePromise();
        await view.renderPromise;
        await framePromise();
      };

      const waitForCounter = async (expected: string): Promise<void> => {
        for (let attempt = 0; attempt < 20; attempt++) {
          await rendered();
          if (counter() === expected) {
            return;
          }
          await Promise.race([
            signalToPromise(model.stateChanged),
            new Promise(resolve => {
              window.setTimeout(resolve, 50);
            })
          ]);
        }
        expect(counter()).toBe(expected);
      };

      beforeEach(async () => {
        widget.context.model.fromString('123');
        undoManager().stopCapturing();
        model = new SearchDocumentModel(provider, 0);
        view = new SearchDocumentView(model);
        Widget.attach(view, document.body);
        view.showReplace();
        model.searchExpression = '123';
        await signalToPromise(model.stateChanged);
        await waitForCounter('1/1');
      });

      afterEach(() => {
        view.dispose();
        model.dispose();
      });

      it('should refresh matches after undo restores deleted text', async () => {
        const deleted = signalToPromise(model.stateChanged);
        sharedModel().updateSource(2, 3, '');
        undoManager().stopCapturing();
        await deleted;
        await waitForCounter('-/-');

        const restored = signalToPromise(model.stateChanged);
        sharedModel().undo();
        await restored;
        await waitForCounter('1/1');
        expect(sharedModel().getSource()).toBe('123');
      });

      it('should refresh matches after redo removes restored text', async () => {
        sharedModel().updateSource(2, 3, '');
        undoManager().stopCapturing();
        await waitForCounter('-/-');

        sharedModel().undo();
        await waitForCounter('1/1');

        const redone = signalToPromise(model.stateChanged);
        sharedModel().redo();
        await redone;
        await waitForCounter('-/-');
        expect(sharedModel().getSource()).toBe('12');
      });

      it('should refresh matches through repeated undo and redo', async () => {
        sharedModel().updateSource(2, 3, '');
        undoManager().stopCapturing();
        await waitForCounter('-/-');

        for (let cycle = 0; cycle < 3; cycle++) {
          sharedModel().undo();
          await waitForCounter('1/1');
          expect(counter()).toBe('1/1');
          sharedModel().redo();
          await waitForCounter('-/-');
          expect(counter()).toBe('-/-');
        }
        expect(sharedModel().getSource()).toBe('12');
      });

      it('should refresh matches after undoing a replacement', async () => {
        model.replaceText = 'xyz';
        await model.replaceCurrentMatch();
        undoManager().stopCapturing();
        await waitForCounter('-/-');
        expect(sharedModel().getSource()).toBe('xyz');

        sharedModel().undo();
        await waitForCounter('1/1');
        expect(sharedModel().getSource()).toBe('123');
      });

      it('should refresh matches after undoing replace all', async () => {
        widget.context.model.fromString('123 123');
        undoManager().stopCapturing();
        model.searchExpression = '123';
        await signalToPromise(model.stateChanged);
        await waitForCounter('1/2');

        model.replaceText = 'x';
        await model.replaceAllMatches();
        undoManager().stopCapturing();
        await waitForCounter('-/-');
        expect(sharedModel().getSource()).toBe('x x');

        sharedModel().undo();
        await waitForCounter('1/2');
        expect(sharedModel().getSource()).toBe('123 123');
      });

      it('should refresh matches after undo with a regular expression', async () => {
        widget.context.model.fromString('a1b a2b');
        undoManager().stopCapturing();
        model.useRegex = true;
        await signalToPromise(model.stateChanged);
        model.searchExpression = 'a.b';
        await signalToPromise(model.stateChanged);
        await waitForCounter('1/2');

        const deleted = signalToPromise(model.stateChanged);
        sharedModel().updateSource(6, 7, '');
        undoManager().stopCapturing();
        await deleted;
        await waitForCounter('1/1');

        sharedModel().undo();
        await waitForCounter('1/2');
        expect(sharedModel().getSource()).toBe('a1b a2b');
      });

      it('should refresh matches after undo with a case-sensitive query', async () => {
        widget.context.model.fromString('Abc abc');
        undoManager().stopCapturing();
        model.caseSensitive = true;
        await signalToPromise(model.stateChanged);
        model.searchExpression = 'Abc';
        await signalToPromise(model.stateChanged);
        await waitForCounter('1/1');

        const deleted = signalToPromise(model.stateChanged);
        sharedModel().updateSource(0, 3, '');
        undoManager().stopCapturing();
        await deleted;
        await waitForCounter('-/-');

        sharedModel().undo();
        await waitForCounter('1/1');
        expect(sharedModel().getSource()).toBe('Abc abc');
      });

      it('should not search again after the query ends', async () => {
        await model.endQuery();
        const startQuery = jest.spyOn(provider, 'startQuery');
        sharedModel().updateSource(2, 3, '');
        undoManager().stopCapturing();
        sharedModel().undo();
        await rendered();
        await rendered();
        expect(startQuery).not.toHaveBeenCalled();
        startQuery.mockRestore();
      });

      it('should not search again when the query is empty', async () => {
        model.searchExpression = '';
        await signalToPromise(model.stateChanged);
        await rendered();

        const startQuery = jest.spyOn(provider, 'startQuery');
        sharedModel().updateSource(0, 0, 'x');
        undoManager().stopCapturing();
        sharedModel().undo();
        await rendered();
        await rendered();
        expect(startQuery).not.toHaveBeenCalled();
        startQuery.mockRestore();
      });
    });
  });
});
