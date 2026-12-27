// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BOMConfigModal from './BOMConfigModal';

const apiGetMock = vi.fn();
const fetchBOMMock = vi.fn();
const createBOMEntryMock = vi.fn();
const updateBOMEntryMock = vi.fn();
const deleteBOMEntryMock = vi.fn();

vi.mock('../api/client', () => ({
  default: {
    get: (...args: unknown[]) => apiGetMock(...args),
  },
  getApiErrorMessage: (err: unknown, fallback: string) => {
    const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
    return typeof detail === 'string' && detail ? detail : fallback;
  },
}));

vi.mock('../services/bomApi', () => ({
  fetchBOM: (...args: unknown[]) => fetchBOMMock(...args),
  createBOMEntry: (...args: unknown[]) => createBOMEntryMock(...args),
  updateBOMEntry: (...args: unknown[]) => updateBOMEntryMock(...args),
  deleteBOMEntry: (...args: unknown[]) => deleteBOMEntryMock(...args),
}));

/* #1914. The modal loads its data in an effect, so static markup shows the
   loading state. The rest of the on-screen wording is read from the source. */

const source = readFileSync(
  resolve(process.cwd(), 'src/components/BOMConfigModal.tsx'),
  'utf8',
);

describe('the parts editor wording', () => {
  it('opens as Parts and loads parts, with a Close parts button', () => {
    const html = renderToStaticMarkup(
      <BOMConfigModal productId={1} productName="Steel chair" onClose={() => undefined} />,
    );
    expect(html).toContain('<p class="eyebrow">Parts</p>');
    expect(html).toContain('Loading parts…');
    expect(html).toContain('aria-label="Close parts"');
    expect(html).not.toContain('Bill of Materials');
    expect(html).not.toContain('components');
  });

  it('uses part wording for adding, removing, errors and the footer', () => {
    for (const text of [
      'Add a part',
      '>Part</label>',
      'Qty for one',
      "adding ? 'Adding…' : 'Add part'",
      'No parts yet. Pick the first part above.',
      'Remove ${c.component_name} from parts',
      "Couldn't load parts. Try again.",
      "Couldn't add this part. Try again.",
      "Couldn't remove this part. Try again.",
      'Part added.',
      'Part removed.',
      'Parts cost for one:',
    ]) {
      expect(source).toContain(text);
    }
  });

  it('keeps the old words out of what the user sees', () => {
    for (const text of [
      'Bill of Materials',
      'Close bill of materials',
      'Loading components',
      'Add component',
      'Component product',
      'Quantity required',
      'No components defined yet',
      'from BOM',
      'Unable to load BOM data',
      'Unable to add component',
      'Unable to remove component',
      'Component added.',
      'Component removed.',
      'Estimated material cost per unit',
    ]) {
      expect(source).not.toContain(text);
    }
  });
});

describe('the parts editor messages and focus', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  const rawPart = {
    id: 2,
    name: 'Chilli Powder',
    sku: 'RAW-01',
    hsn_sac: '',
    price: 120,
    gst_rate: 5,
    unit: 'kg',
    allow_decimal: true,
    maintain_inventory: true,
    is_producable: false,
    track_serials: false,
    current_stock: 10,
    company_id: 1,
    created_at: '2026-01-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Element.prototype.scrollIntoView = vi.fn();
    apiGetMock.mockReset().mockResolvedValue({ data: { items: [rawPart] } });
    fetchBOMMock.mockReset().mockResolvedValue([]);
    createBOMEntryMock.mockReset();
    updateBOMEntryMock.mockReset();
    deleteBOMEntryMock.mockReset();
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = undefined;
    }
    host?.remove();
    host = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function mountModal() {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<BOMConfigModal productId={1} productName="Masala Mix Pack 200g" onClose={() => undefined} />);
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  async function pickPart(name: string) {
    const input = host!.querySelector<HTMLInputElement>('#bom-component-select')!;
    await act(async () => {
      if (document.activeElement === input) {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      } else {
        input.focus();
      }
    });
    const options = Array.from(host!.querySelectorAll<HTMLLIElement>('[role="option"]'));
    const match = options.find((el) => el.textContent?.includes(name));
    expect(match).toBeTruthy();
    await act(async () => {
      match!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
  }

  it('shows only the duplicate error after a prior add succeeded and returns focus to the picker with the list closed', async () => {
    createBOMEntryMock
      .mockResolvedValueOnce({ id: 10 })
      .mockRejectedValueOnce({ response: { data: { detail: 'Chilli Powder is already a part. Change its qty in the list.' } } });

    await mountModal();
    await pickPart('Chilli Powder');

    fetchBOMMock.mockResolvedValueOnce([
      {
        id: 10,
        product_id: 1,
        component_product_id: 2,
        component_name: 'Chilli Powder',
        component_sku: 'RAW-01',
        component_unit: 'kg',
        component_price: 120,
        quantity_required: 1,
      },
    ]);

    const form = host!.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const status = host!.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Part added.');
    expect(status?.className).toBe('field-hint');
    expect((status as HTMLElement | null)?.style.color).toBe('var(--color-success-text)');
    expect(host!.querySelector('[role="alert"]')).toBeNull();
    expect(document.activeElement?.id).toBe('bom-component-select');
    expect(host!.querySelector('[role="listbox"]')).toBeNull();

    await pickPart('Chilli Powder');
    expect(host!.querySelector('[role="status"]')).toBeNull();

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const alert = host!.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe('Chilli Powder is already a part. Change its qty in the list.');
    expect(alert?.className).toBe('form-error');
    expect(host!.querySelector('[role="status"]')).toBeNull();
    expect(host!.textContent).not.toContain('Part added.');
    expect(document.activeElement?.id).toBe('bom-component-select');
    expect(host!.querySelector('[role="listbox"]')).toBeNull();
  });

  it('clears the success message automatically after four seconds', async () => {
    createBOMEntryMock.mockResolvedValueOnce({ id: 10 });
    await mountModal();
    await pickPart('Chilli Powder');

    const form = host!.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(host!.querySelector('[role="status"]')?.textContent).toBe('Part added.');

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    expect(host!.querySelector('[role="status"]')).toBeNull();
  });
});
