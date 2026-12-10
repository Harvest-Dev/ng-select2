/**
 * Performance regression tests.
 *
 * Wall-clock budgets are flaky on shared CI runners, so these tests assert on deterministic
 * operation counters instead (RegExp compilations, DOM reads, listener calls…). Each counter
 * guards the algorithmic complexity of a hot path: a regression shows up as a count that grows
 * with the data size instead of staying constant or linear.
 */
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { Select2HighlightPipe } from './select2-highlight.pipe';
import { Select2Data, Select2Group, Select2Option } from './select2-interfaces';
import { Select2Utils } from './select2-utils';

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
