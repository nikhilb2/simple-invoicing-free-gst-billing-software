import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TemplateEditor } from './DocumentTemplatesPage';
import type { TemplateVariables } from '../features/templates/types';

const META: TemplateVariables = {
  variables: [],
  document_types: {
    tax_invoice: 'Tax Invoice',
    bill_of_supply: 'Bill of Supply',
    quotation: 'Quotation',
    proforma: 'Proforma Invoice',
    credit_note: 'Credit Note',
    delivery_challan: 'Delivery Challan',
  },
  tax_document_types: ['tax_invoice', 'quotation', 'proforma', 'credit_note'],
  composition: false,
  starter_html: '<h1>{{ document.title }}</h1>',
  starter_tax_html: '<h1>{{ document.title }}</h1>',
  starter_css: '',
  css_notes: [],
};

const INITIAL = {
  id: null,
  input: {
    name: '',
    description: null,
    document_types: [] as TemplateVariables['tax_document_types'],
    default_for: [],
    paper: 'a4' as const,
    html: '<p>x</p>',
    css: '',
    custom_fields: {},
  },
};

function renderEditor(extra: { initialNameError?: string; initialTypesError?: string } = {}) {
  return renderToStaticMarkup(
    <TemplateEditor meta={META} initial={INITIAL} onClose={() => {}} {...extra} />,
  );
}

describe('TemplateEditor inline validation wiring (issue 1875)', () => {
  it('omits aria-invalid, aria-describedby and inline alerts when there are no errors', () => {
    const html = renderEditor();
    expect(html).not.toContain('aria-invalid=');
    expect(html).not.toContain('aria-describedby=');
    expect(html).not.toContain('tpl-name-problem');
    expect(html).not.toContain('tpl-types-problem');
    expect(html).not.toContain('tpl-html-problem');
  });

  it('wires the empty-name error directly beneath #tpl-name with ARIA links', () => {
    const html = renderEditor({ initialNameError: 'Give the template a name.' });
    const nameInput = html.indexOf('id="tpl-name"');
    const nameError = html.indexOf('id="tpl-name-problem"');
    const paperField = html.indexOf('id="tpl-paper"');

    expect(nameInput).toBeGreaterThan(-1);
    expect(nameError).toBeGreaterThan(nameInput);
    expect(paperField).toBeGreaterThan(nameError);
    expect(html).toMatch(/<input[^>]*id="tpl-name"[^>]*aria-invalid="true"[^>]*aria-describedby="tpl-name-problem"/);
    expect(html).toContain('id="tpl-name-problem" class="field-error field-error--block" role="alert"');
    expect(html).toContain('Give the template a name.');
    expect(html).not.toContain('tpl-html-problem');
  });

  it('wires the unticked-types error directly beneath the Used for legend with fieldset aria-describedby', () => {
    const html = renderEditor({ initialTypesError: 'Tick at least one document type.' });
    const legend = html.indexOf('>Used for</legend>');
    const typesError = html.indexOf('id="tpl-types-problem"');
    const firstCheckbox = html.indexOf('type="checkbox"');

    expect(legend).toBeGreaterThan(-1);
    expect(typesError).toBeGreaterThan(legend);
    expect(firstCheckbox).toBeGreaterThan(typesError);
    expect(html).toMatch(/<fieldset[^>]*aria-describedby="tpl-types-problem"/);
    expect(html).not.toMatch(/<fieldset[^>]*aria-invalid=/);
    expect(html).toContain('id="tpl-types-problem" class="field-error field-error--block" role="alert"');
    expect(html).toContain('Tick at least one document type.');
    expect(html).not.toContain('tpl-html-problem');
  });

  it('renders both inline errors simultaneously without touching #tpl-html-problem', () => {
    const html = renderEditor({
      initialNameError: 'Give the template a name.',
      initialTypesError: 'Tick at least one document type.',
    });
    expect(html).toContain('id="tpl-name-problem"');
    expect(html).toContain('id="tpl-types-problem"');
    expect(html).not.toContain('tpl-html-problem');
  });
});
