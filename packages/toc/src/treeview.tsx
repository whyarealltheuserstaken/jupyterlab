// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { VDomRenderer } from '@jupyterlab/ui-components';
import type { Message } from '@lumino/messaging';
import * as React from 'react';
import { TableOfContentsTree } from './toctree';
import type { TableOfContents } from './tokens';

/**
 * Table of contents widget.
 */
export class TableOfContentsWidget extends VDomRenderer<TableOfContents.IModel<TableOfContents.IHeading> | null> {
  /**
   * Constructor
   *
   * @param options Widget options
   */
  constructor(options: TableOfContents.IOptions) {
    super(options.model);
    this._placeholderHeadline = options.placeholderHeadline;
    this._placeholderText = options.placeholderText;
    this._latexTypesetter = options.latexTypesetter ?? null;
  }

  /**
   * Render the content of this widget using the virtual DOM.
   *
   * This method will be called anytime the widget needs to be rendered, which
   * includes layout triggered rendering.
   */
  render(): JSX.Element | null {
    if (!this.model || this.model.headings.length === 0) {
      return (
        <div className="jp-TableOfContents-placeholder">
          <div className="jp-TableOfContents-placeholderContent">
            <h3>{this._placeholderHeadline}</h3>
            <p>{this._placeholderText}</p>
          </div>
        </div>
      );
    }

    return (
      <TableOfContentsTree
        activeHeading={this.model.activeHeading}
        documentType={this.model.documentType}
        headings={this.model.headings}
        onCollapseChange={(heading: TableOfContents.IHeading) => {
          this.model!.toggleCollapse({ heading });
        }}
        setActiveHeading={(heading: TableOfContents.IHeading) => {
          this.model!.setActiveHeading(heading);
        }}
      ></TableOfContentsTree>
    );
  }

  /**
   * Called to update the state of the widget.
   */
  protected onUpdateRequest(msg: Message): void {
    super.onUpdateRequest(msg);
    this._typesetMath();
  }

  /**
   * Typeset math in heading text after the React tree is committed.
   *
   * Heading text is rendered as plain text, so typesetting is the step that
   * turns `$...$` and other delimiters into equations.
   */
  private _typesetMath(): void {
    const typesetter = this._latexTypesetter;
    const pending = this.renderPromise;
    if (!typesetter || !pending) {
      return;
    }
    const generation = ++this._typesetGeneration;
    void pending.then(() => {
      if (this.isDisposed || generation !== this._typesetGeneration) {
        return;
      }
      void typesetter.typeset(this.node);
    });
  }

  readonly _placeholderHeadline: string;
  readonly _placeholderText: string;
  private _latexTypesetter: IRenderMime.ILatexTypesetter | null;
  private _typesetGeneration = 0;
}
