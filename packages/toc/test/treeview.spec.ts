// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import type { IRenderMime } from '@jupyterlab/rendermime';
import {
  TableOfContents,
  TableOfContentsPanel,
  TableOfContentsWidget
} from '@jupyterlab/toc';
import { VDomModel } from '@jupyterlab/ui-components';
import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';

/**
 * Minimal table of contents model for widget tests.
 */
class MockModel
  extends VDomModel
  implements TableOfContents.IModel<TableOfContents.IHeading>
{
  constructor(headings: TableOfContents.IHeading[] = []) {
    super();
    this._headings = headings;
  }

  get activeHeading(): TableOfContents.IHeading | null {
    return this._activeHeading;
  }

  readonly activeHeadingChanged: Signal<
    TableOfContents.IModel<TableOfContents.IHeading>,
    TableOfContents.IHeading | null
  > = new Signal<
    TableOfContents.IModel<TableOfContents.IHeading>,
    TableOfContents.IHeading | null
  >(this);

  readonly collapseChanged: Signal<
    TableOfContents.IModel<TableOfContents.IHeading>,
    TableOfContents.IHeading | null
  > = new Signal<
    TableOfContents.IModel<TableOfContents.IHeading>,
    TableOfContents.IHeading | null
  >(this);

  get configuration(): TableOfContents.IConfig {
    return TableOfContents.defaultConfig;
  }

  get documentType(): string {
    return 'notebook';
  }

  get headings(): TableOfContents.IHeading[] {
    return this._headings;
  }

  readonly headingsChanged: Signal<
    TableOfContents.IModel<TableOfContents.IHeading>,
    void
  > = new Signal<TableOfContents.IModel<TableOfContents.IHeading>, void>(this);

  isActive = true;

  setActiveHeading(
    heading: TableOfContents.IHeading | null,
    emitSignal = true
  ): void {
    this._activeHeading = heading;
    this.stateChanged.emit();
    if (emitSignal) {
      this.activeHeadingChanged.emit(heading);
    }
  }

  setConfiguration(): void {
    // No configuration in the mock.
  }

  get supportedOptions(): (keyof TableOfContents.IConfig)[] {
    return [];
  }

  toggleCollapse(): void {
    // Collapse is unused in these tests.
  }

  /**
   * Replace the heading list and notify the view.
   */
  setHeadings(headings: TableOfContents.IHeading[]): void {
    this._headings = headings;
    this.stateChanged.emit();
    this.headingsChanged.emit();
  }

  private _headings: TableOfContents.IHeading[];
  private _activeHeading: TableOfContents.IHeading | null = null;
}

/**
 * Typesetter double that records heading text at each typeset call.
 */
class MockTypesetter implements IRenderMime.ILatexTypesetter {
  readonly snapshots: string[][] = [];

  typeset(node: HTMLElement): void {
    this.snapshots.push(
      Array.from(node.querySelectorAll('.jp-tocItem-content')).map(
        element => element.textContent ?? ''
      )
    );
  }
}

function heading(text: string, level = 1): TableOfContents.IHeading {
  return { text, level };
}

async function renderWidget(
  widget: TableOfContentsWidget,
  waitFor?: () => boolean
): Promise<void> {
  Widget.attach(widget, document.body);
  await widget.renderPromise;
  if (!waitFor) {
    await Promise.resolve();
    return;
  }
  for (let i = 0; i < 50 && !waitFor(); i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

describe('TableOfContentsWidget', () => {
  let widget: TableOfContentsWidget | null = null;

  afterEach(() => {
    if (widget) {
      widget.dispose();
      widget = null;
    }
  });

  describe('#constructor()', () => {
    it('should keep heading markup as text', async () => {
      const model = new MockModel([
        heading('<img src=x onerror=alert(1)> $x$')
      ]);
      widget = new TableOfContentsWidget({
        model,
        placeholderHeadline: 'No Headings',
        placeholderText: 'None'
      });
      await renderWidget(widget);

      const content = widget.node.querySelector('.jp-tocItem-content');
      expect(widget.node.querySelector('img')).toBeNull();
      expect(content?.textContent).toBe('<img src=x onerror=alert(1)> $x$');
    });
  });

  describe('#render()', () => {
    it('should typeset heading math after the tree is rendered', async () => {
      const typesetter = new MockTypesetter();
      const model = new MockModel([
        heading('Title $x=1$'),
        heading('Energy $$E=mc^2$$', 2),
        heading('Angle \\(\\alpha\\)', 2),
        heading('Plain heading', 2)
      ]);
      widget = new TableOfContentsWidget({
        model,
        placeholderHeadline: 'No Headings',
        placeholderText: 'None',
        latexTypesetter: typesetter
      });
      await renderWidget(widget, () =>
        typesetter.snapshots.some(snapshot => snapshot.length > 0)
      );

      expect(typesetter.snapshots[typesetter.snapshots.length - 1]).toEqual([
        'Title $x=1$',
        'Energy $$E=mc^2$$',
        'Angle \\(\\alpha\\)',
        'Plain heading'
      ]);
    });

    it('should typeset again after headings are refreshed', async () => {
      const typesetter = new MockTypesetter();
      const model = new MockModel([heading('First $a$')]);
      widget = new TableOfContentsWidget({
        model,
        placeholderHeadline: 'No Headings',
        placeholderText: 'None',
        latexTypesetter: typesetter
      });
      await renderWidget(widget, () =>
        typesetter.snapshots.some(snapshot => snapshot.length > 0)
      );

      model.setHeadings([heading('Second $b$'), heading('No math', 2)]);
      await widget.renderPromise;
      for (
        let i = 0;
        i < 50 &&
        typesetter.snapshots[typesetter.snapshots.length - 1]?.[0] !==
          'Second $b$';
        i++
      ) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      expect(typesetter.snapshots.length).toBeGreaterThanOrEqual(2);
      expect(typesetter.snapshots[typesetter.snapshots.length - 1]).toEqual([
        'Second $b$',
        'No math'
      ]);
    });

    it('should leave heading text unchanged when no typesetter is given', async () => {
      const model = new MockModel([heading('Title $x=1$')]);
      widget = new TableOfContentsWidget({
        model,
        placeholderHeadline: 'No Headings',
        placeholderText: 'None'
      });
      await renderWidget(widget);

      expect(
        widget.node.querySelector('.jp-tocItem-content')?.textContent
      ).toBe('Title $x=1$');
    });
  });
});

describe('TableOfContentsPanel', () => {
  describe('#constructor()', () => {
    it('should typeset math in the table of contents tree', async () => {
      const typesetter = new MockTypesetter();
      const panel = new TableOfContentsPanel(undefined, typesetter);
      const model = new MockModel([heading('Panel $x$')]);
      panel.model = model;
      Widget.attach(panel, document.body);

      for (let i = 0; i < 50 && typesetter.snapshots.length === 0; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      const tree = panel.node.querySelector('.jp-TableOfContents-tree');
      expect(tree).not.toBeNull();
      expect(typesetter.snapshots.length).toBeGreaterThanOrEqual(1);
      expect(typesetter.snapshots[typesetter.snapshots.length - 1]).toEqual([
        'Panel $x$'
      ]);

      panel.dispose();
    });
  });
});
