import {
    arabicDiacritical,
    defaultMinCountForSearch,
    hebrewDiacritical,
    latinDiacritical,
    protectRegexp,
    unicodePatterns,
} from './select2-const';
import { Select2Data, Select2Group, Select2Option, Select2UpdateValue, Select2Value } from './select2-interfaces';

/** Max entries kept by the label normalization cache (shared by all select2 instances). */
const NORMALIZED_TEXT_CACHE_SIZE = 10_000;

/**
 * Label normalization (~170 unicode replaces) is pure and labels do not change between
 * keystrokes: memoize it so each label is normalized once instead of once per keystroke.
 */
const normalizedTextCache = new Map<string, string>();

/** Max entries kept by the highlight pattern cache (one entry per distinct search text). */
const HIGHLIGHT_PATTERN_CACHE_SIZE = 100;

const highlightPatternCache = new Map<string, RegExp>();

export class Select2Utils {
    static getOptionByValue(data: Select2Data, value: Select2Value) {
        for (const groupOrOption of data) {
            const options = (groupOrOption as Select2Group).options;
            if (options) {
                for (const option of options) {
                    if (option.value === value) {
                        return option;
                    }
                }
            } else if ((groupOrOption as Select2Option).value === value) {
                return groupOrOption as Select2Option;
            }
        }
        return null;
    }

    static getOptionsByValue(
        data: Select2Data,
        value: Select2UpdateValue | null | undefined,
        multiple: boolean | null | undefined,
    ) {
        if (multiple) {
            const values: Select2Value[] = Array.isArray(value) ? value : [];
            if (!values.length) {
                return [];
            }
            const index = Select2Utils.getOptionsIndex(data);
            const result: Select2Option[] = [];
            for (const v of values) {
                const option = index.get(v);
                if (option) {
                    result.push(option);
                }
            }
            return result;
        }
        return Select2Utils.getOptionByValue(data, value as Select2Value);
    }

    /**
     * Value → option index, built in one pass. Like getOptionByValue, the first option with a
     * given value wins. Use it instead of repeated getOptionByValue calls (O(n) each).
     */
    static getOptionsIndex(data: Select2Data): Map<Select2Value, Select2Option> {
        const index = new Map<Select2Value, Select2Option>();
        for (const groupOrOption of data) {
            const options = (groupOrOption as Select2Group).options;
            for (const option of options ?? [groupOrOption as Select2Option]) {
                if (!index.has(option.value)) {
                    index.set(option.value, option);
                }
            }
        }
        return index;
    }

    static getFirstAvailableOption(data: Select2Data): Select2Option | null {
        for (const groupOrOption of data) {
            const options = (groupOrOption as Select2Group).options;
            if (options) {
                for (const option of options) {
                    if (!option.disabled) {
                        return option;
                    }
                }
            } else {
                const option = groupOrOption as Select2Option;
                if (!option.disabled) {
                    return option;
                }
            }
        }
        return null;
    }

    static optionIsNotInFilteredData(filteredData: Select2Data, option: Select2Option | null): boolean {
        if (Select2Utils.isNullOrUndefined(option)) {
            return true;
        }
        for (const groupOrOption of filteredData) {
            const options = (groupOrOption as Select2Group).options;
            if (options && options.includes(option)) {
                return false;
            } else if (groupOrOption === option) {
                return false;
            }
        }
        return true;
    }

    static getPreviousOption(filteredData: Select2Data, hoveringOption: Select2Option | null): Select2Option | null {
        let findIt = Select2Utils.isNullOrUndefined(hoveringOption);
        for (let i = filteredData.length - 1; i >= 0; i--) {
            const groupOrOption = filteredData[i];
            const options = (groupOrOption as Select2Group).options;
            if (options) {
                for (let j = options.length - 1; j >= 0; j--) {
                    const option = options[j];
                    if (findIt && !option.disabled && !option.hide) {
                        return option;
                    }
                    if (!findIt) {
                        findIt = option === hoveringOption;
                    }
                }
            } else {
                const option = groupOrOption as Select2Option;
                if (findIt && !option.disabled && !option.hide) {
                    return option;
                }
                if (!findIt) {
                    findIt = option === hoveringOption;
                }
            }
        }
        return null;
    }

    static getNextOption(filteredData: Select2Data | null, hoveringOption: Select2Option | null): Select2Option | null {
        let findIt = Select2Utils.isNullOrUndefined(hoveringOption);
        if (filteredData) {
            for (const groupOrOption of filteredData) {
                const options = (groupOrOption as Select2Group).options;
                if (options) {
                    for (const option of options) {
                        if (findIt) {
                            if (!option.disabled && !option.hide) {
                                return option;
                            }
                        } else {
                            findIt = option === hoveringOption;
                        }
                    }
                } else {
                    const option = groupOrOption as Select2Option;
                    if (findIt) {
                        if (!option.disabled && !option.hide) {
                            return option;
                        }
                    } else {
                        findIt = option === hoveringOption;
                    }
                }
            }
        }
        return null;
    }

    static getFirstOption(filteredData: Select2Data): Select2Option | null {
        const firstElement = filteredData[0];
        if (this.isOption(firstElement)) {
            return firstElement;
        } else {
            return firstElement.options[0] ?? null;
        }
    }

    static getLastOption(filteredData: Select2Data): Select2Option | null {
        const lastElement = filteredData.at(-1);
        if (!lastElement) {
            return null;
        }
        if (this.isOption(lastElement)) {
            return lastElement;
        } else {
            return lastElement.options.at(-1) ?? null;
        }
    }

    static isGroup(element: Select2Group | Select2Option): element is Select2Group {
        return !!(element as Select2Group).options;
    }

    static isOption(element: Select2Group | Select2Option): element is Select2Option {
        return !this.isGroup(element);
    }

    static getReduceData(data: Select2Data, maxResults = 0): { result: Select2Data; reduce: boolean } {
        if (maxResults > 0) {
            let counter = 0;
            const result: Select2Data = [];
            // debugger;

            for (const groupOrOption of data) {
                const options = (groupOrOption as Select2Group).options;
                if (options) {
                    const group: Select2Group | Select2Option = {
                        ...groupOrOption,
                        options: [],
                    };
                    result.push(group);
                    for (const item of options) {
                        group.options.push(item);
                        counter++;
                        if (counter === maxResults) {
                            return { result, reduce: true };
                        }
                    }
                } else {
                    result.push(groupOrOption);
                    counter++;
                }
                if (counter === maxResults) {
                    return { result, reduce: true };
                }
            }
            return { result, reduce: false };
        } else {
            return { result: data, reduce: false };
        }
    }

    static getFilteredData(
        data: Select2Data,
        searchText: string | null,
        editPattern?: (str: string) => string,
    ): Select2Data {
        if (searchText) {
            // The search pattern does not depend on the option: compile it once per search
            const pattern = new RegExp(Select2Utils.formatPattern(searchText, editPattern), 'i');
            const result: Select2Data = [];
            for (const groupOrOption of data) {
                const options = (groupOrOption as Select2Group).options;
                if (options) {
                    const filteredOptions = options.filter(option =>
                        Select2Utils.matchSearchPattern(option.label, pattern),
                    );
                    if (filteredOptions.length) {
                        result.push({
                            ...groupOrOption,
                            options: filteredOptions,
                        });
                    }
                } else if (Select2Utils.matchSearchPattern(groupOrOption.label, pattern)) {
                    result.push(groupOrOption);
                }
            }
            return result;
        } else {
            return data;
        }
    }

    static getFilteredSelectedData(
        data: Select2Data,
        selectedOptions: Select2Option | Select2Option[] | null,
    ): Select2Data {
        const result: Select2Data = [];
        for (const groupOrOption of data) {
            const options = (groupOrOption as Select2Group).options;
            if (options) {
                const filteredOptions = options.filter(
                    group => Select2Utils.isSelected(selectedOptions, group, true) === 'false',
                );
                if (filteredOptions.length) {
                    result.push({
                        ...groupOrOption,
                        options: filteredOptions,
                    });
                }
            } else if (Select2Utils.isSelected(selectedOptions, groupOrOption as Select2Option, true) === 'false') {
                result.push(groupOrOption);
            }
        }
        return result;
    }

    static isSearchboxHidden(data: Select2Data, minCountForSearch?: number): boolean {
        if (minCountForSearch === undefined || minCountForSearch === null || isNaN(+minCountForSearch)) {
            minCountForSearch = defaultMinCountForSearch;
        }
        const optionCount = Select2Utils.getOptionsCount(data);
        return optionCount < +minCountForSearch;
    }

    static isSelected(
        options: Select2Option | Select2Option[] | null,
        option: Select2Option,
        multiple: boolean | null | undefined,
    ) {
        return multiple
            ? options && (options as Select2Option[]).some(op => op.value === option.value)
                ? 'true'
                : 'false'
            : options && option.value === (options as Select2Option).value
              ? 'true'
              : 'false';
    }

    static removeSelection(options: Select2Option | Select2Option[] | null, option: Select2Option) {
        for (let i = 0; i < (options as Select2Option[]).length; i++) {
            if ((options as Select2Option[])[i].value === option.value) {
                (options as Select2Option[]).splice(i, 1);
                return;
            }
        }
    }

    private static getOptionsCount(data: Select2Data) {
        let count = 0;
        if (Array.isArray(data)) {
            for (const groupOrOption of data) {
                const options = (groupOrOption as Select2Group).options;
                count += options ? options.length : 1;
            }
        }
        return count;
    }

    private static isNullOrUndefined(value: any): value is null | undefined {
        return value === null || value === undefined;
    }

    /** `pattern` must not have the `g` flag (stateless `test`). */
    private static matchSearchPattern(label: string, pattern: RegExp): boolean {
        return pattern.test(Select2Utils.formatSansUnicode(label));
    }

    static protectPattern(str: string): string {
        return str.replace(protectRegexp, '\\$&');
    }

    private static formatSansUnicode(str: string): string {
        let normalized = normalizedTextCache.get(str);
        if (normalized === undefined) {
            normalized = str;
            for (const unicodePattern of unicodePatterns) {
                normalized = normalized.replace(unicodePattern.s, unicodePattern.l);
            }
            // reuse-before-build: whole-cache eviction keeps memory bounded without LRU bookkeeping;
            // switch to an LRU if apps with more distinct labels than the cap show cache thrashing.
            if (normalizedTextCache.size >= NORMALIZED_TEXT_CACHE_SIZE) {
                normalizedTextCache.clear();
            }
            normalizedTextCache.set(str, normalized);
        }
        return normalized;
    }

    static patternUnicode(str: string): string {
        for (const unicodePattern of unicodePatterns) {
            const pattern = unicodePattern.s.toString().replace('/gi', '').substring(1);
            str = str.replace(
                new RegExp(
                    `((${unicodePattern.e ?? unicodePattern.l}|${pattern})${unicodePattern.d?.pattern ?? ''})`,
                    'gi',
                ),
                `((${unicodePattern.l}|${pattern})${unicodePattern.d?.tmp ?? ''})`,
            );
        }

        str = str
            .replaceAll(latinDiacritical.tmp, latinDiacritical.pattern)
            .replaceAll(arabicDiacritical.tmp, arabicDiacritical.pattern)
            .replaceAll(hebrewDiacritical.tmp, hebrewDiacritical.pattern);

        return str;
    }

    /**
     * Global, case-insensitive pattern capturing the search text (unicode-aware) for highlighting.
     * Building it costs ~170 RegExp compilations, and the pipe runs once per rendered option (each
     * row has its own pipe instance), so the compiled pattern is cached per search text.
     */
    static getHighlightPattern(search: string): RegExp {
        let pattern = highlightPatternCache.get(search);
        if (!pattern) {
            pattern = new RegExp(`(${Select2Utils.patternUnicode(Select2Utils.protectPattern(search))})`, 'gi');
            if (highlightPatternCache.size >= HIGHLIGHT_PATTERN_CACHE_SIZE) {
                highlightPatternCache.clear();
            }
            highlightPatternCache.set(search, pattern);
        }
        // `replace` resets lastIndex for global patterns, but keep the shared instance stateless anyway
        pattern.lastIndex = 0;
        return pattern;
    }

    static formatPattern(str: string, editPattern?: (str: string) => string): string {
        str = Select2Utils.formatSansUnicode(Select2Utils.protectPattern(str));

        if (editPattern && typeof editPattern === 'function') {
            str = editPattern(str);
        }
        return str;
    }
}
