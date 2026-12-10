/**
 * Performance regression tests.
 *
 * Wall-clock budgets are flaky on shared CI runners, so these tests assert on deterministic
 * operation counters instead (RegExp compilations, DOM reads, listener calls…). Each counter
 * guards the algorithmic complexity of a hot path: a regression shows up as a count that grows
 * with the data size instead of staying constant or linear.
 */
import { ViewportRuler } from '@angular/cdk/scrolling';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';

import { Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Select2GroupDirective } from './select2-group.directive';
import { Select2HighlightPipe } from './select2-highlight.pipe';
import { Select2Data, Select2Group, Select2Option, Select2UpdateValue } from './select2-interfaces';
import { Select2OptionDirective } from './select2-option.directive';
import { Select2Utils } from './select2-utils';
import { Select2 } from './select2.component';

// ── Helpers ────────────────────────────────────────────────────────────

const NativeRegExp = RegExp;

/** Runs `fn` and returns how many times `new RegExp(...)` / `RegExp(...)` was called. */
function countRegExpConstructions(fn: () => void): number {
    let count = 0;
    globalThis.RegExp = new Proxy(NativeRegExp, {
        construct(target, args) {
            count++;
            return new target(...(args as [string, string?]));
        },
        apply(target, _this, args) {
            count++;
            return target(...(args as [string, string?]));
        },
    });
    try {
        fn();
    } finally {
        globalThis.RegExp = NativeRegExp;
    }
    return count;
}

function buildOptions(size: number, prefix = 'Option'): Select2Option[] {
    return Array.from({ length: size }, (_, i) => ({ value: `v${i}`, label: `${prefix} numéro ${i}` }));
}

function buildGroups(groups: number, optionsByGroup: number): Select2Group[] {
    return Array.from({ length: groups }, (_, g) => ({
        label: `Group ${g}`,
        options: buildOptions(optionsByGroup, `G${g} option`),
    }));
}

@Component({
    template: `<select2
        [data]="data"
        [value]="value"
        [multiple]="multiple"
        [hideSelectedItems]="hideSelectedItems"
        [showOptionCheckbox]="showOptionCheckbox"
    />`,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [Select2],
})
class PerfHostComponent {
    data: Select2Data = [];
    value: Select2UpdateValue = undefined;
    multiple = false;
    hideSelectedItems = false;
    showOptionCheckbox = false;
}

function createHost(init: Partial<PerfHostComponent>): {
    fixture: ComponentFixture<PerfHostComponent>;
    select2: Select2;
} {
    TestBed.configureTestingModule({ imports: [PerfHostComponent] });
    const fixture = TestBed.createComponent(PerfHostComponent);
    Object.assign(fixture.componentInstance, init);
    fixture.changeDetectorRef.detectChanges();
    const select2 = fixture.debugElement.children[0].componentInstance as Select2;
    return { fixture, select2 };
}

function openDropdown(fixture: ComponentFixture<unknown>) {
    (fixture.nativeElement.querySelector('.selection') as HTMLElement).click();
    fixture.changeDetectorRef.detectChanges();
}

function keydown(element: HTMLElement, key: string) {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

afterEach(() => {
    globalThis.RegExp = NativeRegExp;
    vi.restoreAllMocks();
});

// ── Search filtering ───────────────────────────────────────────────────

describe('Perf: search filtering (Select2Utils.getFilteredData)', () => {
    it('compiles the search pattern once per search, not once per option', () => {
        const data: Select2Data = buildOptions(500);

        const count = countRegExpConstructions(() => Select2Utils.getFilteredData(data, 'numéro 1'));

        expect(count).toBe(1);
    });

    it('calls editPattern once per search, not once per option', () => {
        const data: Select2Data = buildOptions(500);
        const editPattern = vi.fn((str: string) => str);

        Select2Utils.getFilteredData(data, 'numéro', editPattern);

        expect(editPattern).toHaveBeenCalledTimes(1);
    });

    it('tests each grouped option label only once', () => {
        const data: Select2Data = buildGroups(5, 100);
        const spy = vi.spyOn(Select2Utils as any, 'formatSansUnicode');

        Select2Utils.getFilteredData(data, 'option');

        // 500 option labels + 1 search text; the `some` + `filter` double pass used to add 1 per group
        expect(spy).toHaveBeenCalledTimes(500 + 1);
    });

    it('normalizes each label once, not on every keystroke', () => {
        const data: Select2Data = buildOptions(500, 'Cache label');
        Select2Utils.getFilteredData(data, 'c'); // first keystroke warms the cache

        const replaceSpy = vi.spyOn(String.prototype, 'replace');
        Select2Utils.getFilteredData(data, 'ca');
        Select2Utils.getFilteredData(data, 'cac');

        // Only the new search texts are normalized (~170 replaces each), never the 500 labels
        // again (that would be 2 × 500 × ~170 = ~170 000 replaces)
        expect(replaceSpy.mock.calls.length).toBeLessThan(1_000);
    });
});

// ── Search highlighting ────────────────────────────────────────────────

describe('Perf: search highlighting (Select2HighlightPipe)', () => {
    it('builds the highlight pattern once per search text, not once per option', () => {
        TestBed.configureTestingModule({
            providers: [{ provide: DomSanitizer, useValue: { bypassSecurityTrustHtml: (html: string) => html } }],
        });
        // One pipe instance per rendered row, like in the @for of the dropdown
        const pipes = TestBed.runInInjectionContext(() =>
            Array.from({ length: 500 }, () => new Select2HighlightPipe()),
        );
        const labels = buildOptions(500).map(o => o.label);

        const count = countRegExpConstructions(() =>
            pipes.forEach((pipe, i) => pipe.transform(labels[i], 'numéro unique 42')),
        );

        // A single pattern build (~170 unicode sub-patterns), instead of 500 × ~170
        expect(count).toBeLessThan(500);
    });

    it('keeps highlighting every occurrence when the cached pattern is reused', () => {
        TestBed.configureTestingModule({
            providers: [{ provide: DomSanitizer, useValue: { bypassSecurityTrustHtml: (html: string) => html } }],
        });
        const pipe = TestBed.runInInjectionContext(() => new Select2HighlightPipe());
        const expected =
            '<span class="select2-highlight-text">ab</span>-<span class="select2-highlight-text">ab</span>';

        expect(pipe.transform('ab-ab', 'ab')).toBe(expected);
        expect(pipe.transform('ab-ab', 'ab')).toBe(expected);
    });
});

// ── Keyboard navigation ────────────────────────────────────────────────

describe('Perf: keyboard navigation', () => {
    it('never reads innerText (forced layout) to locate the hovered option', () => {
        const data = buildOptions(100);
        const { fixture, select2 } = createHost({ data });
        openDropdown(fixture);
        const results = fixture.nativeElement.querySelector('.select2-results__options') as HTMLElement;
        const innerTextSpy = vi.spyOn(HTMLElement.prototype, 'innerText', 'get');

        for (let i = 0; i < 20; i++) {
            keydown(results, 'ArrowDown');
        }
        keydown(results, 'PageDown');
        keydown(results, 'End');
        fixture.changeDetectorRef.detectChanges();

        expect(innerTextSpy).not.toHaveBeenCalled();
        expect(select2.hoveringOptionId()).toBe(select2.getElementId(data[99]));
    });

    it('still scrolls the hovered option into view', () => {
        const { fixture } = createHost({ data: buildOptions(50) });
        openDropdown(fixture);
        const results = fixture.nativeElement.querySelector('.select2-results__options') as HTMLElement;
        const rows = Array.from(results.querySelectorAll<HTMLElement>('li[role="option"]'));
        // Results box shows 100px; each row is 20px high
        vi.spyOn(results, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 100 } as DOMRect);
        rows.forEach((row, i) =>
            vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: i * 20, bottom: i * 20 + 20 } as DOMRect),
        );

        keydown(results, 'End');

        expect(results.scrollTop).toBeGreaterThan(0);
    });
});

// ── Element ids / @for tracking ────────────────────────────────────────

function typeSearch(fixture: ComponentFixture<unknown>, text: string) {
    const input = fixture.nativeElement.querySelector('.select2-search__field') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keyup', { key: text.at(-1), bubbles: true }));
    fixture.changeDetectorRef.detectChanges();
}

describe('Perf: element ids and @for tracking', () => {
    // hideSelectedItems renders filtered *copies* of the groups from the very first render,
    // so the original group objects never get an id from the template
    it('renders without duplicated @for track keys (NG0955)', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const { fixture } = createHost({ data: buildGroups(3, 20), multiple: true, hideSelectedItems: true });
        openDropdown(fixture);
        typeSearch(fixture, 'option');
        typeSearch(fixture, 'option 1');

        const ng0955 = warnSpy.mock.calls.filter(args => String(args[0]).includes('NG0955'));
        expect(ng0955).toHaveLength(0);
    });

    it('keeps unique group ids when groups are copied by the filter', () => {
        const { fixture } = createHost({ data: buildGroups(4, 10), multiple: true, hideSelectedItems: true });
        openDropdown(fixture);
        typeSearch(fixture, 'option');

        const groupIds = Array.from<HTMLElement>(
            fixture.nativeElement.querySelectorAll('.select2-results__group > span[id]'),
        ).map(el => el.id);
        expect(groupIds).toHaveLength(4);
        expect(new Set(groupIds).size).toBe(4);
    });

    it('does not scan the whole data to compute each option id (no O(n²) first render)', () => {
        TestBed.configureTestingModule({ imports: [PerfHostComponent] });
        const fixture = TestBed.createComponent(PerfHostComponent);
        fixture.componentInstance.data = buildOptions(300);
        const pathSpy = vi.spyOn(Select2.prototype, '_getElementPath');

        fixture.changeDetectorRef.detectChanges();
        openDropdown(fixture);

        expect(pathSpy).not.toHaveBeenCalled();
    });
});

// ── Value lookups ──────────────────────────────────────────────────────

/** Options whose `value` getter counts its reads, to measure lookup complexity. */
function buildCountingOptions(size: number): { options: Select2Option[]; reads: () => number } {
    let reads = 0;
    const options = Array.from({ length: size }, (_, i) => {
        const option = { label: `Option ${i}` } as Select2Option;
        Object.defineProperty(option, 'value', {
            get: () => {
                reads++;
                return `v${i}`;
            },
            enumerable: true,
        });
        return option;
    });
    return { options, reads: () => reads };
}

describe('Perf: value lookups', () => {
    it('resolves many values in linear time (Select2Utils.getOptionsByValue)', () => {
        const { options, reads } = buildCountingOptions(1000);
        const values = Array.from({ length: 500 }, (_, i) => `v${999 - i}`);

        const result = Select2Utils.getOptionsByValue(options, values, true) as Select2Option[];

        expect(result).toHaveLength(500);
        expect(result[0]).toBe(options[999]);
        // one pass over the data (~2 reads per option), instead of ~375 000 reads
        expect(reads()).toBeLessThan(3 * 1000);
    });

    it('remaps the selected options in linear time when data is updated', () => {
        const { options, reads } = buildCountingOptions(400);
        const { select2 } = createHost({ data: options, multiple: true });
        select2.selectedOption = options.slice(0, 200);
        const before = reads();

        (select2 as any).updateFilteredData();

        // ~600 reads (index + selection), instead of 400 × 200 + 200²
        expect(reads() - before).toBeLessThan(5 * 600);
        expect(select2.selectedOption).toEqual(options.slice(0, 200));
    });
});

// ── Preselection (writeValue in multiple mode) ─────────────────────────

describe('Perf: multiple preselection', () => {
    it('filters the data once, not once per preselected value (hideSelectedItems)', () => {
        // Kept small on purpose: the assertion is a call count, independent of the size, and the
        // rendering of a large list is slow in happy-dom (timeouts under parallel load)
        const data = buildOptions(200);
        const { fixture, select2 } = createHost({ data, multiple: true, hideSelectedItems: true });
        const filterSpy = vi.spyOn(select2 as any, 'updateFilteredData');

        fixture.componentInstance.value = data.slice(0, 100).map(o => o.value);
        fixture.changeDetectorRef.detectChanges();

        // ngOnChanges + one batched preselection, instead of one call per value (100+)
        expect(filterSpy.mock.calls.length).toBeLessThanOrEqual(3);
        expect(select2.selectedOption).toEqual(data.slice(0, 100));
    });

    it('toggles duplicated values like successive select() calls', () => {
        const data = buildOptions(5);
        const { fixture, select2 } = createHost({ data, multiple: true });

        fixture.componentInstance.value = ['v1', 'v2', 'v1', 'v3'];
        fixture.changeDetectorRef.detectChanges();

        expect(select2.selectedOption).toEqual([data[2], data[3]]);
    });
});

// ── Template mode (<ng-option> / <ng-group>) ───────────────────────────

@Component({
    template: `<select2>
        @for (o of options; track o) {
            <ng-option [value]="o">Item {{ o }} {{ suffix }}</ng-option>
        }
        <ng-group label="Group">
            @for (o of options; track o) {
                <ng-option [value]="'g' + o">Grouped {{ o }}</ng-option>
            }
        </ng-group>
    </select2>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [Select2, Select2OptionDirective, Select2GroupDirective],
})
class TemplateModeHostComponent {
    options = Array.from({ length: 100 }, (_, i) => i);
    suffix = '';
}

describe('Perf: template mode content dirty-check', () => {
    it('does not serialize the projected content on change detection when nothing changed', async () => {
        TestBed.configureTestingModule({ imports: [TemplateModeHostComponent] });
        const fixture = TestBed.createComponent(TemplateModeHostComponent);
        fixture.changeDetectorRef.detectChanges();
        await fixture.whenStable();
        fixture.changeDetectorRef.detectChanges();
        const innerHtmlSpy = vi.spyOn(Element.prototype, 'innerHTML', 'get');

        for (let i = 0; i < 20; i++) {
            fixture.changeDetectorRef.detectChanges();
        }

        // used to be 20 cycles × 201 elements (+ nested reads) = 4 000+ serializations
        expect(innerHtmlSpy).not.toHaveBeenCalled();
    });

    it('still picks up interpolation changes in the projected content', async () => {
        TestBed.configureTestingModule({ imports: [TemplateModeHostComponent] });
        const fixture = TestBed.createComponent(TemplateModeHostComponent);
        fixture.changeDetectorRef.detectChanges();
        await fixture.whenStable();
        const select2 = fixture.debugElement.children[0].componentInstance as Select2;

        fixture.componentInstance.suffix = 'updated';
        fixture.changeDetectorRef.detectChanges(); // renders the new text
        fixture.changeDetectorRef.detectChanges(); // ngDoCheck sees the mutation
        await fixture.whenStable();

        expect(Select2Utils.getOptionByValue(select2.filteredData()!, 0)?.label).toBe('Item 0 updated');
    });
});

// ── Document click listener ────────────────────────────────────────────

@Component({
    template: `@for (i of instances; track i) {
        <select2 [data]="data" />
    }`,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [Select2],
})
class ManySelectsHostComponent {
    instances = Array.from({ length: 30 }, (_, i) => i);
    data: Select2Data = buildOptions(5);
}

describe('Perf: document click handling', () => {
    function createManySelects() {
        TestBed.configureTestingModule({ imports: [ManySelectsHostComponent] });
        const fixture = TestBed.createComponent(ManySelectsHostComponent);
        fixture.changeDetectorRef.detectChanges();
        document.body.appendChild(fixture.nativeElement);
        return fixture;
    }

    it('idle instances do not handle document clicks', () => {
        const fixture = createManySelects();
        const clickSpy = vi.spyOn(Select2.prototype, 'clickDetection');

        document.body.click();

        expect(clickSpy).not.toHaveBeenCalled();
        fixture.nativeElement.remove();
    });

    it('only the open instance handles document clicks, and stops once closed', () => {
        const fixture = createManySelects();
        const clickSpy = vi.spyOn(Select2.prototype, 'clickDetection');
        const first = fixture.debugElement.children[0].componentInstance as Select2;

        (fixture.nativeElement.querySelector('.selection') as HTMLElement).click();
        fixture.changeDetectorRef.detectChanges();
        expect(first.isOpen).toBe(true);
        clickSpy.mockClear();

        document.body.click(); // outside click: closes and blurs the open instance
        fixture.changeDetectorRef.detectChanges();
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(first.isOpen).toBe(false);
        expect(first.focused).toBe(false);

        clickSpy.mockClear();
        document.body.click();
        expect(clickSpy).not.toHaveBeenCalled();
        fixture.nativeElement.remove();
    });
});

// ── Selected state in the rendered list ────────────────────────────────

describe('Perf: selected state of rendered options', () => {
    it('checks the selected state of each option in O(1) on a change detection pass', () => {
        const { options, reads } = buildCountingOptions(300);
        const { fixture, select2 } = createHost({ data: options, multiple: true, showOptionCheckbox: true });
        fixture.componentInstance.value = options.map(o => o.value);
        fixture.changeDetectorRef.detectChanges();
        openDropdown(fixture);
        const before = reads();

        (select2 as any)._changeDetectorRef.markForCheck();
        fixture.changeDetectorRef.detectChanges();

        // a few reads per option, instead of 2 × 300 × ~150 scans of the selection
        expect(reads() - before).toBeLessThan(10 * 300);
        const rows = fixture.nativeElement.querySelectorAll('li[role="option"][aria-selected="true"]');
        expect(rows).toHaveLength(300);
    });

    it('reflects same-length selection changes on the next pass', () => {
        const data = buildOptions(5);
        const { fixture, select2 } = createHost({ data, multiple: true });
        fixture.componentInstance.value = ['v0', 'v1'];
        fixture.changeDetectorRef.detectChanges();
        openDropdown(fixture);
        expect(select2.isSelected(data[0])).toBe('true');

        // swap one selected option in place: same array, same length
        (select2.selectedOption as Select2Option[]).splice(0, 1, data[4]);
        (select2 as any)._changeDetectorRef.markForCheck();
        fixture.changeDetectorRef.detectChanges();

        const selected = Array.from<HTMLElement>(
            fixture.nativeElement.querySelectorAll('li[role="option"][aria-selected="true"]'),
        ).map(el => el.textContent?.trim());
        expect(selected).toEqual([data[1].label, data[4].label]);
    });
});

// ── Subscriptions lifecycle ────────────────────────────────────────────

describe('Perf: subscriptions lifecycle', () => {
    it('keeps a single viewport subscription across `multiple` changes and releases it on destroy', async () => {
        let active = 0;
        const viewportChange = new Observable<Event>(() => {
            active++;
            return () => active--;
        });
        TestBed.configureTestingModule({
            imports: [PerfHostComponent],
            providers: [{ provide: ViewportRuler, useValue: { change: () => viewportChange } }],
        });
        const fixture = TestBed.createComponent(PerfHostComponent);
        fixture.componentInstance.data = buildOptions(5);
        fixture.changeDetectorRef.detectChanges();

        for (const multiple of [true, false, true]) {
            fixture.componentInstance.multiple = multiple;
            fixture.changeDetectorRef.detectChanges();
            await fixture.whenStable();
        }
        expect(active).toBe(1);

        fixture.destroy();
        expect(active).toBe(0);
    });
});

// ── Template mode data rebuild ─────────────────────────────────────────

@Component({
    template: `<select2>
        @for (o of options; track o) {
            <ng-option [value]="o" [label]="'Item ' + o + suffix" />
        }
        @for (g of groups; track g) {
            <ng-group [label]="'Group ' + g">
                @for (o of groupOptions; track o) {
                    <ng-option [value]="g + '-' + o" [label]="'Grouped ' + o" />
                }
            </ng-group>
        }
    </select2>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [Select2, Select2OptionDirective, Select2GroupDirective],
})
class ManyGroupsHostComponent {
    options = Array.from({ length: 200 }, (_, i) => i);
    groups = Array.from({ length: 20 }, (_, i) => i);
    groupOptions = Array.from({ length: 10 }, (_, i) => i);
    suffix = '';
}

describe('Perf: template mode data rebuild', () => {
    it('separates top-level options from grouped ones without scanning every group', async () => {
        TestBed.configureTestingModule({ imports: [ManyGroupsHostComponent] });
        const fixture = TestBed.createComponent(ManyGroupsHostComponent);
        fixture.changeDetectorRef.detectChanges();
        await fixture.whenStable();
        const select2 = fixture.debugElement.children[0].componentInstance as Select2;
        const includesSpy = vi.spyOn(Array.prototype, 'includes');

        fixture.componentInstance.suffix = '!'; // a label input change re-runs the rebuild effect
        fixture.changeDetectorRef.detectChanges();
        await fixture.whenStable();

        expect(Select2Utils.getOptionByValue(select2.filteredData()!, 0)?.label).toBe('Item 0!');
        // the former filter scanned the 20 groups for each of the 200 top-level options (4 000 calls)
        expect(includesSpy.mock.calls.length).toBeLessThan(200);
    });
});
