import { CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import {
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    ConnectedOverlayPositionChange,
    ConnectionPositionPair,
    VerticalConnectionPos,
} from '@angular/cdk/overlay';
import { ViewportRuler } from '@angular/cdk/scrolling';
import { NgTemplateOutlet } from '@angular/common';
import {
    AfterViewInit,
    ChangeDetectorRef,
    Component,
    DoCheck,
    ElementRef,
    OnChanges,
    OnDestroy,
    OnInit,
    Renderer2,
    SimpleChanges,
    TemplateRef,
    booleanAttribute,
    computed,
    contentChildren,
    effect,
    inject,
    input,
    numberAttribute,
    output,
    signal,
    untracked,
    viewChild,
    viewChildren,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, FormGroupDirective, NgControl, NgForm } from '@angular/forms';

import { Subject, Subscription, debounceTime, fromEvent } from 'rxjs';

import { Select2ContentDirective } from './select2-content.directive';
import { Select2GroupDirective } from './select2-group.directive';
import { Select2HighlightPipe } from './select2-highlight.pipe';
import {
    Select2AutoCreateEvent,
    Select2Data,
    Select2Group,
    Select2Option,
    Select2RemoveEvent,
    Select2ScrollEvent,
    Select2SearchEvent,
    Select2SelectionOverride,
    Select2Template,
    Select2UpdateEvent,
    Select2UpdateValue,
    Select2Value,
} from './select2-interfaces';
import { Select2OptionDirective } from './select2-option.directive';
import { Select2Utils } from './select2-utils';

let nextUniqueId = 0;

interface KeyInfo {
    key: string;
    altKey: boolean;
}

const OPEN_KEYS_NATIVE: (string | KeyInfo)[] = ['Enter', ' '];
const CLOSE_KEYS_NATIVE: (string | KeyInfo)[] = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'];
const OPEN_KEYS: (string | KeyInfo)[] = ['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Home', 'End', 'PageUp', 'PageDown'];
const ON_OPEN_KEYS: (string | KeyInfo)[] = ['Home', 'End', 'PageUp', 'PageDown'];
const CLOSE_KEYS: (string | KeyInfo)[] = ['Escape', 'Tab', { key: 'ArrowUp', altKey: true }];

@Component({
    selector: 'select2, ng-select2',
    templateUrl: './select2.component.html',
    styleUrls: ['./select2.component.scss'],
    imports: [CdkOverlayOrigin, NgTemplateOutlet, CdkConnectedOverlay, CdkDropList, CdkDrag, Select2HighlightPipe],
    host: {
        '[id]': 'id()',
        '[class.select2-selection-nowrap]': 'selectionNoWrap()',
        '[class.material]': 'classMaterial()',
        '[class.nostyle]': 'classNostyle()',
        '[class.borderless]': 'classBorderless()',
        '[class.select2-above]': 'select2above()',
    },
})
export class Select2 implements ControlValueAccessor, OnInit, DoCheck, AfterViewInit, OnDestroy, OnChanges {
    protected _viewportRuler = inject(ViewportRuler);
    private _changeDetectorRef = inject(ChangeDetectorRef);
    private _renderer = inject(Renderer2);
    private _parentForm = inject(NgForm, { optional: true });
    private _parentFormGroup = inject(FormGroupDirective, { optional: true });
    public _control = inject(NgControl, { optional: true, self: true });

    readonly _uid = `select2-${nextUniqueId++}`;
    // ----------------------- signal-input

    /** data of options & option groups */
    readonly data = input<Select2Data>([]);

    /** minimum characters to start filter search */
    readonly minCharForSearch = input(0, { transform: numberAttribute });

    /** text placeholder */
    readonly displaySearchStatus = input<'default' | 'hidden' | 'always' | undefined>(undefined);

    /** text placeholder */
    readonly placeholder = input<string | undefined>(undefined);

    /** in multiple: maximum selection element (0 = no limit) */
    readonly limitSelection = input(0, { transform: numberAttribute });

    /** dropdown position */
    readonly listPosition = input<'above' | 'below' | 'auto'>('below');

    /** overlay with CDK Angular position */
    readonly overlay = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** select one or more item */
    readonly multiple = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** drag'n drop list of items in multiple */
    readonly multipleDrag = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** use the material style */
    readonly styleMode = input<'material' | 'noStyle' | 'borderless' | 'default'>('default');

    /** message when no result */
    readonly noResultMessage = input<string>();

    /** maximum results limit (0 = no limit) */
    readonly maxResults = input(0, { transform: numberAttribute });

    /** message when maximum results */
    readonly maxResultsMessage = input('Too many results…');

    /** infinite scroll distance */
    readonly infiniteScrollDistance = input(1.5, { transform: numberAttribute });

    /** infinite scroll distance */
    readonly infiniteScrollThrottle = input(150, { transform: numberAttribute });

    /** infinite scroll activated */
    readonly infiniteScroll = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** auto create if not exist */
    readonly autoCreate = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** no template for label selection */
    readonly noLabelTemplate = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** use it for change the pattern of the filter search */
    readonly editPattern = input<((str: string) => string) | undefined>(undefined);

    /** template(s) for formatting */
    readonly templates = input<Select2Template>(undefined);

    /** template for formatting selected option */
    readonly templateSelection = input<TemplateRef<any> | undefined>(undefined);

    /** the max height of the results container when opening the select */
    readonly resultMaxHeight = input('200px');

    /** Active Search event */
    readonly customSearchEnabled = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** minimal data of show the search field */
    readonly minCountForSearch = input(undefined, { transform: numberAttribute });

    /** Unique id of the element. */
    readonly id = input<string>(this._uid);

    /** Unique id of label element. */
    readonly idLabel = computed(() => `${this.id()}-label`);

    /** Unique id of combo element. */
    readonly idCombo = computed(() => `${this.id()}-combo`);

    /** Unique id of options element. */
    readonly idOptions = computed(() => `${this.id()}-options`);

    /** Unique id of overlay element. */
    readonly idOverlay = computed(() => `${this.id()}-overlay`);

    /** Whether the element is required. */
    readonly required = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Whether selected items should be hidden. */
    readonly disabled = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Whether items are hidden when has. */
    readonly hideSelectedItems = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Whether the element is readonly. */
    readonly readonly = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** The input element's value. */
    readonly value = input<Select2UpdateValue>();

    /** Tab index for the select2 element. */
    readonly tabIndex = input(0, { transform: numberAttribute });

    /** reset with no selected value */
    readonly resettable = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** selected value when × is clicked */
    readonly resetSelectedValue = input<any>(undefined);

    /** like native select keyboard navigation (only single mode) */
    readonly nativeKeyboard = input<boolean, unknown>(false, { transform: booleanAttribute });

    /**
     * Typeahead/search mode (single mode only).
     * The visible selection area becomes a text input; the value bound via ngModel
     * is the raw text typed by the user (or the label of a selected suggestion).
     * The dropdown shows filtered suggestions while typing.
     */
    readonly typeahead = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** highlight search text */
    readonly highlightText = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** grid: item by line
     * * 0 = no grid
     * * number = item by line (4)
     * * string = minimal size item (100px)
     */
    readonly grid = input('');

    /**
     * Replace selection by a text
     * * if string: `%size%` = total selected options
     * * if function: juste show the string
     */
    readonly selectionOverride = input<Select2SelectionOverride | undefined>(undefined);

    /** force selection on one line */
    readonly selectionNoWrap = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Add an option to select or remove all (if all is selected) */
    readonly showSelectAll = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Show a checkbox next to each option */
    readonly showOptionCheckbox = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** Text for remove all options */
    readonly removeAllText = input('Remove all');

    /** Text for select all options */
    readonly selectAllText = input('Select all');

    // -- WAI related inputs ---

    /** title attribute applied to the input */
    readonly title = input<string>();

    /** aria-labelledby attribute applied to the input, to specify en external label */
    readonly ariaLabelledby = input<string>();

    /** aria-describedby attribute applied to the input */
    readonly ariaDescribedby = input<string>();

    /** aria-invalid attribute applied to the input, to force error state */
    readonly ariaInvalid = input<boolean, unknown>(false, { transform: booleanAttribute });

    /** description of the reset button when using 'resettable'. Default value : 'Reset' */
    readonly ariaResetButtonDescription = input<string>('Reset');

    // ----------------------- output

    readonly update = output<Select2UpdateEvent<Select2UpdateValue>>();
    readonly autoCreateItem = output<Select2AutoCreateEvent<Select2UpdateValue>>();
    // The outputs below are named after DOM events (no-output-native). They are part of the public
    // API: renaming them would be a breaking change for every consumer.
    readonly open = output<Select2>();
    // eslint-disable-next-line @angular-eslint/no-output-native
    readonly close = output<Select2>();
    // eslint-disable-next-line @angular-eslint/no-output-native
    readonly focus = output<Select2>();
    // eslint-disable-next-line @angular-eslint/no-output-native
    readonly blur = output<Select2>();
    // eslint-disable-next-line @angular-eslint/no-output-native
    readonly search = output<Select2SearchEvent<Select2UpdateValue>>();
    // eslint-disable-next-line @angular-eslint/no-output-native
    readonly scroll = output<Select2ScrollEvent>();
    readonly removeOption = output<Select2RemoveEvent<Select2UpdateValue>>();

    // ----------------------- signal viewChild

    readonly cdkConnectedOverlay = viewChild.required(CdkConnectedOverlay);
    readonly selection = viewChild.required<ElementRef<HTMLElement>>('selection');
    readonly resultContainer = viewChild<ElementRef<HTMLElement>>('results');
    readonly results = viewChildren<ElementRef>('result');
    readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
    readonly typeaheadInput = viewChild<ElementRef<HTMLInputElement>>('typeaheadInput');
    readonly dropdown = viewChild<ElementRef<HTMLElement>>('dropdown');

    // ----------------------- content children (ng-option / ng-group template mode)

    /** Top-level <ng-option> elements (not inside a <ng-group>) */
    readonly _ngOptions = contentChildren(Select2OptionDirective);

    /** <ng-group> elements */
    readonly _ngGroups = contentChildren(Select2GroupDirective);

    // ----------------------- internal var

    readonly classMaterial = computed(() => this.styleMode() === 'material');

    readonly classNostyle = computed(() => this.styleMode() === 'noStyle');

    readonly classBorderless = computed(() => this.styleMode() === 'borderless');

    readonly select2above = computed(() =>
        !this.overlay() ? this.listPosition() === 'above' : this._isAbobeOverlay(),
    );

    selectedOption: Select2Option | Select2Option[] | null = null;

    get isOpen(): boolean {
        return this._isOpen;
    }

    set isOpen(isOpen: boolean) {
        this._isOpen = isOpen;
        this._syncDocumentClickListener();
    }

    searchStyle: string | undefined;

    /** Whether the element is focused or not. */
    get focused(): boolean {
        return this._focused;
    }

    set focused(focused: boolean) {
        this._focused = focused;
        this._syncDocumentClickListener();
    }

    private _isOpen = false;
    private _focused = false;

    private _selectedValuesCache: {
        options: Select2Option[];
        length: number;
        values: Set<Select2Value>;
    } | null = null;

    /** Removes the document click listener; set only while the select is open or focused. */
    private _removeDocumentClickListener: (() => void) | null = null;

    filteredData = signal<Select2Data | undefined>(undefined);

    get select2Options(): Select2Option[] {
        return this.multiple() ? ((this.selectedOption as Select2Option[]) ?? []) : [];
    }

    get select2Option(): Select2Option | null {
        return this.multiple() ? null : (this.selectedOption as Select2Option);
    }

    get searchText() {
        return this.innerSearchText;
    }

    protected set searchText(text: string) {
        this.innerSearchText = text;
    }

    get disabledState() {
        return this._control?.disabled ?? this._disabled;
    }

    protected overlayWidth: number | string = '';
    protected overlayHeight: number | string = '';
    protected _triggerRect: DOMRect | undefined;
    protected _dropdownRect: DOMRect | undefined;

    protected readonly _positions = computed(() => {
        switch (this.listPosition()) {
            case 'above':
                return [
                    new ConnectionPositionPair(
                        { originX: 'start', originY: 'top' },
                        { overlayX: 'start', overlayY: 'bottom' },
                    ),
                ];
            case 'auto':
                return [
                    new ConnectionPositionPair(
                        { originX: 'start', originY: 'bottom' },
                        { overlayX: 'start', overlayY: 'top' },
                    ),
                    new ConnectionPositionPair(
                        { originX: 'start', originY: 'top' },
                        { overlayX: 'start', overlayY: 'bottom' },
                    ),
                ];

            default:
                return [
                    new ConnectionPositionPair(
                        { originX: 'start', originY: 'bottom' },
                        { overlayX: 'start', overlayY: 'top' },
                    ),
                ];
        }
    });

    protected maxResultsExceeded: boolean | undefined;

    private hoveringOption = signal<Select2Option | null>(null);
    hoveringOptionId = computed(() => this.getElementId(this.hoveringOption()));

    private innerSearchText = '';
    protected isSearchboxHidden: boolean | undefined;

    /** Flag set during mousedown on a dropdown option to prevent focusout from closing the dropdown */
    private _mouseDownOnOption = false;

    private selectionElement: HTMLElement | undefined;

    private get resultsElement(): HTMLElement | undefined {
        const container = this.resultContainer();
        return container ? container.nativeElement : undefined;
    }

    private _stateChanges = new Subject<void>();

    /** Tab index for the element. */
    protected get _tabIndex(): number {
        return this.disabledState ? -1 : this.tabIndex();
    }

    /**
     * Whether the component runs in typeahead mode. Typeahead is a single-mode
     * feature; combining it with `multiple` is not supported, so the guard is
     * centralized here rather than repeated at every call site.
     */
    protected get _isTypeahead(): boolean {
        return this.typeahead() && !this.multiple();
    }

    private _data: Select2Data = [];

    private _disabled = false;
    private _destroyed = false;

    protected _value: Select2UpdateValue | null = null;
    private _previousNativeValue: Select2UpdateValue | undefined;
    private _overlayPosition = signal<VerticalConnectionPos | undefined>(undefined);
    private toObservable = new Subscription();

    protected Array = Array;

    constructor() {
        if (this._control) {
            this._control.valueAccessor = this;
        }
        // Subscribed once here (ngOnInit is re-run on each `multiple` change) and released on destroy
        this.toObservable.add(this._viewportRuler.change(100).subscribe(() => this._onViewportChange()));
        this.toObservable.add(
            toObservable(this.multiple).subscribe(() => {
                this.ngOnInit();
            }),
        );
        this.toObservable.add(
            toObservable(this.minCountForSearch).subscribe(() => {
                this.updateSearchBox();
            }),
        );
        this.toObservable.add(
            toObservable(this.typeahead).subscribe(() => {
                this.updateSearchBox();
            }),
        );
        this.toObservable.add(
            toObservable(this.disabled).subscribe(disabled => {
                this.setDisabledState(disabled);
            }),
        );
        // Rebuild _data whenever content children or any of their inputs change (template mode).
        // effect() re-runs synchronously in Angular's reactive context whenever any signal it
        // reads changes — including contentChildren signals and every input() of each directive.
        // untracked() isolates the side-effect (updateFilteredData reads many other signals)
        // so only _ngGroups/_ngOptions and the directive inputs are tracked dependencies.
        effect(() => {
            const grps = this._ngGroups();
            const opts = this._ngOptions();
            if (grps.length === 0 && opts.length === 0) {
                return;
            }

            // Read directive input signals here (tracked zone) so the effect re-runs
            // when any input changes. Guard against required inputs not yet initialized
            // (NG0950) by wrapping in try/catch — the effect will re-run once bindings resolve.
            let data: Select2Data;
            try {
                // options nested in a group, in one Set: O(1) membership instead of a scan per group
                const nested = new Set<Select2OptionDirective>(
                    grps.flatMap(g => g._ngOptions() as readonly Select2OptionDirective[]),
                );
                data = [...grps.map(g => g.toGroup()), ...opts.filter(o => !nested.has(o)).map(o => o.toOption())];
            } catch {
                // Required inputs not yet available — skip this run, effect will re-trigger
                return;
            }

            untracked(() => {
                this._data = data;
                this.updateFilteredData();
                // If selectedOption was never initialized (ngOnInit ran before content children
                // were available), resolve it now from the freshly populated _data.
                if (this.selectedOption === null) {
                    const controlValue = this._control ? this._control.value : this.value();
                    const option = Select2Utils.getOptionsByValue(this._data, controlValue, this.multiple());
                    if (option !== null) {
                        this.selectedOption = option;
                    }
                    this.hoveringOption.set(Select2Utils.getOptionByValue(this._data, this.value));
                }
                // Use a microtask to schedule change detection after Angular completes
                // its current initialization cycle. This avoids issues on direct page reload
                // where detectChanges() during effect() can fail silently.
                Promise.resolve().then(() => {
                    if (!this._destroyed) {
                        this._changeDetectorRef.markForCheck();
                    }
                });
            });
        });
    }

    ngOnChanges(changes: SimpleChanges): void {
        let updateFilterData;
        if (changes['data']) {
            // Only use the bound data if no content children are present (template mode takes priority)
            if (this._ngOptions().length === 0 && this._ngGroups().length === 0) {
                this._data = changes['data'].currentValue;
            }
            updateFilterData = true;
        }
        if (changes['value']) {
            const value = changes['value'].currentValue;
            if (this.testValueChange(this._value, value)) {
                if (this._value === null) {
                    this._value = value;
                }
                this.writeValue(value);
                updateFilterData = true;
            }
        }
        // now call update filter data so that _data and the current selected values are set
        if (updateFilterData) {
            this.updateFilteredData();
        }
    }

    clickDetection(e: MouseEvent) {
        // In typeahead mode: the input + option mousedown/click handlers manage open/close
        // and focus entirely. The global click detection would call _focus() a second time
        // (in addition to focusout), fighting with the native focus of the typeahead input.
        if (this._isTypeahead) {
            return;
        }
        if (this.isOpen) {
            const target = e.target as HTMLElement;
            if (!this.ifParentContainsClass(target, 'selection')) {
                if (
                    (!this.ifParentContainsClass(target, 'select2-dropdown') &&
                        !this.multiple() &&
                        !this.hideSelectedItems()) ||
                    !(
                        this.ifParentContainsClass(target, 'select2-results__option') ||
                        this.ifParentContainsClass(target, 'select2-dropdown')
                    )
                ) {
                    this.toggleOpenAndClose();
                }

                if (!this.overlay() && !this.ifParentContainsId(target, this.id())) {
                    this.clickExit();
                }
            } else if (!this.ifParentContainsId(target, this.id())) {
                this.toggleOpenAndClose();
                this.clickExit();
            }
        } else if (this.focused) {
            const target = e.target as HTMLElement;
            this._focus(this.clickOnSelect2Element(target));
        }
    }

    /** View -> model callback called when select has been touched */
    private _onTouched = () => {
        // do nothing
    };

    /** View -> model callback called when value changes */
    private _onChange: (value: any) => void = () => {
        // do nothing
    };

    _onViewportChange(): void {
        if (this.isOpen) {
            this.triggerRect();
        }
    }

    ngOnInit() {
        const controlValue = this._control ? this._control.value : this.value();
        const option = Select2Utils.getOptionsByValue(this._data, controlValue, this.multiple());
        if (option !== null) {
            this.selectedOption = option;
        }
        if (!Array.isArray(option)) {
            this.hoveringOption.set(Select2Utils.getOptionByValue(this._data, this.value));
        }
        this.updateSearchBox();
    }

    ngAfterViewInit() {
        this.toObservable.add(
            this.cdkConnectedOverlay().positionChange.subscribe((posChange: ConnectedOverlayPositionChange) => {
                if (
                    this.listPosition() === 'auto' &&
                    posChange.connectionPair?.originY &&
                    this._overlayPosition() !== posChange.connectionPair.originY
                ) {
                    this.triggerRect();
                    this._overlayPosition.set(posChange.connectionPair.originY);
                    this._changeDetectorRef.markForCheck();
                }
            }),
        );

        this.selectionElement = this.selection().nativeElement;
        this.triggerRect();
        this._setupScrollListener();
    }

    ngDoCheck() {
        this._selectedValuesCache = null;
        this.updateSearchBox();
        this._dirtyCheckNativeValue();
        this._refreshProjectedContent();
        if (this._triggerRect) {
            if (this.overlayWidth !== this._triggerRect.width) {
                this.overlayWidth = this._triggerRect.width;
                this._changeDetectorRef.markForCheck();
            }
            if (
                this._dropdownRect &&
                this._dropdownRect.height > 0 &&
                this.overlayHeight !== this._dropdownRect.height
            ) {
                this.overlayHeight = this.listPosition() === 'auto' ? this._dropdownRect.height : 0;
                this.fixValue();
            }
        }
    }

    ngOnDestroy(): void {
        this._destroyed = true;
        this._syncDocumentClickListener();
        this.toObservable.unsubscribe();
    }

    /**
     * clickDetection only acts while the select is open or focused: listen to document clicks only
     * in that state, instead of having every instance of the page handle (and mark for check on)
     * every click of the document.
     */
    private _syncDocumentClickListener() {
        const needed = (this._isOpen || this._focused) && !this._destroyed;
        if (needed && !this._removeDocumentClickListener) {
            this._removeDocumentClickListener = this._renderer.listen('document', 'click', (e: MouseEvent) => {
                this.clickDetection(e);
                // a host listener used to mark the view for check automatically
                this._changeDetectorRef.markForCheck();
            });
        } else if (!needed && this._removeDocumentClickListener) {
            this._removeDocumentClickListener();
            this._removeDocumentClickListener = null;
        }
    }

    /**
     * Template mode only: dirty-check the rendered text content of every projected <ng-option>
     * (top-level and nested in <ng-group>) so interpolation changes ({{ }}) are picked up.
     * Updating an option's _projectedContent signal re-triggers the data rebuild effect.
     */
    private _refreshProjectedContent(): void {
        const groups = this._ngGroups();
        const topOptions = this._ngOptions();
        if (groups.length === 0 && topOptions.length === 0) {
            return;
        }
        // Only serialize the content of elements whose subtree actually mutated
        const refresh = (content: Select2ContentDirective) => {
            if (content._hasPendingContentChanges()) {
                content._refreshProjectedContent();
            }
        };
        for (const opt of topOptions) {
            refresh(opt);
        }
        for (const grp of groups) {
            refresh(grp);
            for (const opt of grp._ngOptions() as readonly Select2OptionDirective[]) {
                refresh(opt);
            }
        }
    }

    fixValue() {
        if (!Array.isArray(this.selectedOption) && this.multiple()) {
            const selectedOption = this.selectedOption;
            this.selectedOption = [];
            setTimeout(() => {
                if (!this._destroyed) {
                    this.select(selectedOption);
                    this._changeDetectorRef.markForCheck();
                }
            });
        } else if (Array.isArray(this.selectedOption) && !this.multiple()) {
            const selectedOption = this.selectedOption[0];
            this.selectedOption = null;
            setTimeout(() => {
                if (!this._destroyed) {
                    this.select(selectedOption);
                    this._changeDetectorRef.markForCheck();
                }
            });
        } else {
            this._changeDetectorRef.markForCheck();
        }
    }

    updateSearchBox() {
        if (this._isTypeahead) {
            // In typeahead mode, the visible input IS the search box — hide the dropdown one
            this.isSearchboxHidden = true;
        } else if (this.autoCreate() && !this.multiple()) {
            this.isSearchboxHidden = false;
        } else {
            const hidden =
                this.displaySearchStatus() === 'hidden' ||
                (this.displaySearchStatus() !== 'always' &&
                    !this.customSearchEnabled() &&
                    Select2Utils.isSearchboxHidden(this._data, this.minCountForSearch()));

            if (this.isSearchboxHidden !== hidden) {
                this.isSearchboxHidden = hidden;
            }
        }
    }

    getOptionStyle(option: Select2Option) {
        return (
            'select2-results__option ' +
            (option.hide ? 'select2-results__option--hide ' : '') +
            (option === this.hoveringOption() ? 'select2-results__option--highlighted ' : '') +
            (option.classes || '')
        );
    }

    mouseenter(option: Select2Option) {
        if (!option.disabled) {
            this.hoveringOption.set(option);
        }
    }

    click(option: Select2Option) {
        this._mouseDownOnOption = false;
        if (!this.disabledState && this.testSelection(option)) {
            this.select(option);
        }
    }

    reset(event?: MouseEvent) {
        this._mouseDownOnOption = false;
        const resetSelectedValue = this.resetSelectedValue();
        if (this._isTypeahead) {
            // In typeahead mode: clear the text input, reset the filtered suggestions,
            // close the dropdown and emit empty value.
            this.innerSearchText = '';
            this.select(null);
            this.updateFilteredData();
            if (this.isOpen) {
                this.isOpen = false;
                this.close.emit(this);
            }
        } else {
            this.select(
                resetSelectedValue !== undefined
                    ? (Select2Utils.getOptionByValue(this._data, resetSelectedValue) ?? null)
                    : null,
            );
        }

        if (event) {
            this.stopEvent(event);
        }
        this._focus(true);
    }

    prevChange(event: Event) {
        event.stopPropagation();
    }

    preventBlur(event: MouseEvent) {
        // Prevent the dropdown from stealing focus from the typeahead input,
        // which would trigger focusout and close the dropdown before the click
        // on an option is processed.
        event.preventDefault();
        this._mouseDownOnOption = true;
    }

    stopEvent(event: Event) {
        event.preventDefault();
        event.stopPropagation();
    }

    toggleOpenAndClose(focus = true, open?: boolean, event?: KeyboardEvent) {
        if (this.disabledState || this.readonly()) {
            return;
        }
        this._focus(focus);

        const onOpenAction = event && this._testKey(event, ON_OPEN_KEYS);
        const changeEmit = this.isOpen !== (open ?? !this.isOpen);
        this.isOpen = open ?? !this.isOpen;
        if (this.isOpen) {
            if (this._isTypeahead) {
                // In typeahead mode: keep existing text, re-filter, focus the typeahead input
                this.updateFilteredData();
                this._focusTypeaheadInput(focus);
            } else if (!this.isSearchboxHidden) {
                this.innerSearchText = '';
                this.updateFilteredData();
                this._focusSearchbox(focus);
            }

            if (this._shouldKeyDownOnOpen(changeEmit, event)) {
                this.keyDown(event!);
            } else {
                this._scrollToInitialOption();
                this._handleOnOpenAction(onOpenAction, event);
                this._changeDetectorRef.markForCheck();

                this.triggerRect();
                this.cdkConnectedOverlay().overlayRef?.updatePosition();
            }
            if (changeEmit) {
                this.open.emit(this);
            }
        } else if (changeEmit) {
            this.close.emit(this);
        }

        this._changeDetectorRef.markForCheck();
    }

    hasTemplate(option: Select2Option | Select2Group, defaultValue: string, select: boolean = false) {
        const templates: any = this.templates();
        const templatesValue: any = this.templates();
        return (
            (select
                ? templates?.[(option as Select2Option).templateSelectionId ?? ''] instanceof TemplateRef ||
                  templates?.[`${defaultValue}Selection`] instanceof TemplateRef ||
                  templates?.[`templateSelection`] instanceof TemplateRef ||
                  this.templateSelection() instanceof TemplateRef
                : false) ||
            templatesValue?.[option.templateId ?? ''] instanceof TemplateRef ||
            templatesValue?.[defaultValue] instanceof TemplateRef ||
            templatesValue?.['template'] instanceof TemplateRef ||
            templatesValue instanceof TemplateRef ||
            false
        );
    }

    getTemplate(option: Select2Option | Select2Group, defaultValue: string, select: boolean = false) {
        const templates: any = this.templates();
        const templatesValue: any = this.templates();
        if (!this.hasTemplate(option, defaultValue, select)) {
            return undefined;
        }
        const selectionTemplate = select
            ? templates?.[(option as Select2Option).templateSelectionId ?? ''] ||
              templates?.[`${defaultValue}Selection`] ||
              templates?.[`templateSelection`] ||
              this.templateSelection()
            : undefined;
        return (
            selectionTemplate ||
            templatesValue?.[option.templateId ?? ''] ||
            templatesValue?.[defaultValue] ||
            templatesValue?.['template'] ||
            templatesValue
        );
    }

    getContext(option: Select2Option) {
        return { ...option, searchText: this.searchText, highlightText: this.highlightText() };
    }

    triggerRect() {
        this._triggerRect = this.selectionElement?.getBoundingClientRect();
        const dropdown = this.dropdown();
        this._dropdownRect = dropdown?.nativeElement ? dropdown.nativeElement.getBoundingClientRect() : undefined;
    }

    isNumber(o: any): boolean {
        return !isNaN(o - 0) && o !== null && o !== '' && o !== false;
    }

    selectAll() {
        if (!this.disabledState && this.multiple()) {
            if (!this.selectAllTest()) {
                const options: Select2Option[] = [];
                this._data.forEach(e => {
                    if (Select2Utils.isGroup(e)) {
                        e.options.forEach(f => {
                            if (!f.disabled && !f.hide) {
                                options.push(f);
                            }
                        });
                    } else if (!e.disabled && !e.hide) {
                        options.push(e);
                    }
                });
                this.selectedOption = options;
                this.writeValue(options.map(e => e.value));
            } else {
                this.selectedOption = [];
                this.writeValue([]);
            }

            this.isOpen = false;
            this.close.emit(this);
        }
    }

    selectAllTest() {
        if (this.multiple() && Array.isArray(this.selectedOption) && this.selectedOption.length) {
            let options = 0;
            this._data.forEach(e => {
                if (Select2Utils.isGroup(e)) {
                    e.options.forEach(f => {
                        if (!f.disabled && !f.hide) {
                            options++;
                        }
                    });
                } else if (!e.disabled && !e.hide) {
                    options++;
                }
            });
            return this.selectedOption.length === options;
        }
        return false;
    }

    private testSelection(option: Select2Option) {
        if (option.disabled) {
            return false;
        }

        const limitSelection = this.limitSelection();
        return !this.multiple() || !limitSelection || this.optionsSize() < limitSelection;
    }

    private testValueChange(value1: Select2UpdateValue | null, value2: Select2UpdateValue | undefined) {
        if (
            ((value1 === null || value1 === undefined) && (value2 === null || value2 === undefined)) ||
            value1 === value2
        ) {
            return false;
        }
        if (
            this.multiple() &&
            (value1 as Select2Value[])?.length &&
            (value2 as Select2Value[])?.length &&
            (value1 as Select2Value[]).length === (value2 as Select2Value[]).length
        ) {
            for (const e1 of value1 as Select2Value[]) {
                const test = (value2 as Select2Value[]).indexOf(e1) > -1;
                if (!test) {
                    return true;
                }
            }
            return false;
        }
        return true;
    }

    /**
     * Assigns the DOM id of every group/option of `_data` that has none, in a single pass.
     * Doing it before filtering matters: filtered groups are copies, so an id assigned lazily
     * on a copy is lost (and `_getElementPath` cannot find the copy, giving duplicate ids),
     * and `@for` tracks on `id`, which would otherwise be undefined on first render.
     */
    private _assignElementIds() {
        const prefix = `${this.id()}-option`;
        for (let i = 0; i < this._data.length; i++) {
            const groupOrOption = this._data[i];
            // same rule and format as getElementId (an empty id counts as missing)
            groupOrOption.id ||= `${prefix}-${i}`;
            if (Select2Utils.isGroup(groupOrOption)) {
                for (let j = 0; j < groupOrOption.options.length; j++) {
                    groupOrOption.options[j].id ||= `${prefix}-${i}-${j}`;
                }
            }
        }
    }

    private updateFilteredData() {
        this._assignElementIds();
        let result = this._data;

        if (this.multiple() && this.hideSelectedItems()) {
            result = Select2Utils.getFilteredSelectedData(result, this.selectedOption);
        }
        if (!this.customSearchEnabled() && this.searchText && this.searchText.length >= +this.minCharForSearch()) {
            result = Select2Utils.getFilteredData(result, this.searchText, this.editPattern());
        }
        if (this.maxResults() > 0) {
            const data = Select2Utils.getReduceData(result, +this.maxResults());
            result = data.result;
            this.maxResultsExceeded = data.reduce;
        } else {
            this.maxResultsExceeded = false;
        }

        if (Select2Utils.optionIsNotInFilteredData(result, this.hoveringOption())) {
            // In typeahead mode: do not pre-highlight the first suggestion. The user
            // navigates into the list explicitly with the arrow keys.
            this.hoveringOption.set(this._isTypeahead ? null : Select2Utils.getFirstAvailableOption(result));
        }

        this.filteredData.set(result);

        // replace selected options when data change

        if (this.multiple() && Array.isArray(this.selectedOption) && this.selectedOption.length) {
            const index = Select2Utils.getOptionsIndex(this._data);
            // preserve selection order
            this.selectedOption = this.selectedOption.map(e => index.get(e.value)!);
        } else if (!Array.isArray(this.selectedOption) && this.selectedOption) {
            let option: Select2Option | null = null;
            this._data.forEach(e => {
                if (Select2Utils.isGroup(e)) {
                    e.options.forEach(f => {
                        if ((this.selectedOption as Select2Option).value === f.value) {
                            option = f;
                        }
                    });
                } else if ((this.selectedOption as Select2Option).value === e.value) {
                    option = e;
                }
            });
            this.selectedOption = option;
        }
        this._changeDetectorRef.markForCheck();
    }

    private clickExit() {
        this._focus(false);
    }

    private isInSelect(elt: Element): boolean {
        return this.ifParentContainsId(elt, this.id()) || this.ifParentContainsId(elt, this.idOverlay());
    }

    private ifParentContainsClass(element: Element, cssClass: string): boolean {
        return this.getParentElementByClass(element, cssClass) !== null;
    }

    private ifParentContainsId(element: Element, id: string): boolean {
        return this.getParentElementById(element, id) !== null;
    }

    private getParentElementByClass(element: Element, cssClass: string): Element | null {
        return this.containClasses(element, cssClass.trim().split(/\s+/))
            ? element
            : element.parentElement
              ? this.getParentElementByClass(element.parentElement, cssClass)
              : null;
    }

    private getParentElementById(element: Element, id: string): Element | null {
        return element.id === id
            ? element
            : element.parentElement
              ? this.getParentElementById(element.parentElement, id)
              : null;
    }

    private containClasses(element: Element, cssClasses: string[]): boolean {
        if (!element.classList) {
            return false;
        }

        for (const cssClass of cssClasses) {
            if (!element.classList.contains(cssClass)) {
                return false;
            }
        }

        return true;
    }

    private containAlmostOneClasses(element: HTMLElement, cssClasses: string[]): boolean {
        let containAlmostOne = false;
        for (const cssClass of cssClasses) {
            if (element.classList.contains(cssClass)) {
                containAlmostOne = true;
            }
        }

        return containAlmostOne;
    }

    private clickOnSelect2Element(element: HTMLElement): boolean {
        return this.containAlmostOneClasses(element, [
            'select2-overlay-backdrop',
            'select2-label-content',
            'select2-selection__rendered',
            'select2-results__option',
        ]);
    }

    focusin(options?: FocusOptions) {
        // Note: in typeahead mode the template binds (focus) directly to
        // _updateFocusState(true) on the input, so focusin() is only used by
        // the non-typeahead selection element.
        if (!this.disabledState) {
            this._focus(true, options);
        }
    }

    focusout(event: FocusEvent) {
        // In typeahead mode: ignore focusout if it was triggered by a mousedown on an option
        // (the click hasn't fired yet — we must not close the dropdown prematurely).
        if (this._mouseDownOnOption) {
            return;
        }
        if (!event.relatedTarget || !this.isInSelect(event.relatedTarget as Element)) {
            this._focus(false);
            // In typeahead mode: emit the raw typed text on blur if it differs from current value,
            // and close the dropdown (focus left the component).
            if (this._isTypeahead) {
                const currentText = this.innerSearchText;
                if (this.testDiffValue(this._value, currentText)) {
                    this._value = currentText;
                    this._onChange(currentText);
                    this.updateEvent(currentText);
                }
                if (this.isOpen) {
                    this.isOpen = false;
                    this.close.emit(this);
                    this._changeDetectorRef.markForCheck();
                }
            }
            this._onTouched();
        }
    }

    select(option: Select2Option | null, emit: boolean = true, closeOnSelect: boolean = true) {
        let value: any;

        if (option !== null && option !== undefined) {
            if (this.multiple()) {
                this.selectedOption ??= [];
                const options = this.selectedOption as Select2Option[];
                const index = options.findIndex(op => op.value === option.value);
                if (index === -1) {
                    options.push(option);
                } else {
                    options.splice(index, 1);
                }

                value = (this.selectedOption as Select2Option[]).map(op => op.value);
            } else {
                this.selectedOption = option;
                if (closeOnSelect && this.isOpen) {
                    this.isOpen = false;
                    this.close.emit(this);
                    if (!this.typeahead()) {
                        this.selectionElement?.focus();
                    }
                    // In typeahead mode: focus stays on the typeahead input naturally
                    // (mousedown preventDefault kept focus there during click on option)
                }
                // In typeahead mode: the emitted value is the label text, and the visible
                // input is updated to reflect the selected suggestion's label.
                if (this._isTypeahead) {
                    value = option.label;
                    this.innerSearchText = option.label;
                } else {
                    value = option.value;
                }
            }
        } else {
            // when remove value
            const hasSelection = Array.isArray(this.selectedOption)
                ? this.selectedOption.length > 0
                : !!this.selectedOption;
            if (hasSelection) {
                value = '';
            }
            this.selectedOption = null;
            // In typeahead mode: clear the visible input too
            if (this._isTypeahead) {
                this.innerSearchText = '';
            }
        }

        if (this.multiple() && this.hideSelectedItems()) {
            this.updateFilteredData();
        }

        emit &&= value !== undefined && this.testDiffValue(this._value, value);

        if (this._control) {
            this._onChange(value);
        }

        if (emit) {
            this.writeValue(value);
            setTimeout(() => {
                if (!this._destroyed) {
                    this.updateEvent(value);
                }
            });
        }
    }

    private testDiffValue(val1: Select2UpdateValue | null, val2: any) {
        if (Array.isArray(val1)) {
            return val1.length !== val2.length;
        }
        return val1 !== val2;
    }

    keyDown(event: KeyboardEvent, create = false) {
        if (this.disabledState) {
            return;
        }

        // autoCreate, press Enter, and the input (trimmed) is not empty.
        if (create && this._testKey(event, ['Enter']) && (event.target as HTMLInputElement).value?.trim()) {
            this.createAndAdd(event);
        } else if (this._isTypeahead && !this.isOpen && this._testKey(event, [{ key: 'ArrowDown', altKey: false }])) {
            // In typeahead mode: ArrowDown reopens the dropdown when it is closed.
            this.isOpen = true;
            this.updateFilteredData();
            this.triggerRect();
            this.cdkConnectedOverlay().overlayRef?.updatePosition();
            this.open.emit(this);
            this._changeDetectorRef.markForCheck();
            event.preventDefault();
        } else if (this._testKey(event, [{ key: 'ArrowDown', altKey: false }])) {
            this.moveDown();
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, [{ key: 'ArrowUp', altKey: false }])) {
            this.moveUp();
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, ['Home'])) {
            this.moveStart();
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, ['End'])) {
            this.moveEnd();
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, ['PageUp'])) {
            this.moveUp(10);
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, ['PageDown'])) {
            this.moveDown(10);
            this.actionAfterKeyDownMoveAction(event);
        } else if (this._testKey(event, ['Enter'])) {
            if (this._isTypeahead) {
                // In typeahead mode: Enter validates the typed text, not the hovered suggestion.
                this._validateTypeaheadText();
            } else {
                this.selectByEnter(true);
            }
            event.preventDefault();
        } else if (this.isSearchboxHidden && this._testKey(event, [' '])) {
            this.prevChange(event);
        } else if (this._isTypeahead && this._testKey(event, ['Escape'])) {
            // In typeahead mode: Escape returns focus to the input (and closes if open).
            if (this.isOpen) {
                this.isOpen = false;
                this.close.emit(this);
            }
            this._focusTypeaheadInput(true);
            this._changeDetectorRef.markForCheck();
            event.preventDefault();
        } else if (this._testKey(event, CLOSE_KEYS) && this.isOpen) {
            this.toggleOpenAndClose();
            this._focus(true);
        }
    }

    private actionAfterKeyDownMoveAction(event: KeyboardEvent) {
        event.preventDefault();
        if (this.nativeKeyboard() && !this.multiple()) {
            this.selectByEnter(false);
        }
        // In typeahead mode: move focus away from the input onto the listbox so the
        // arrow keys drive the suggestion list (aria-activedescendant pattern).
        if (this._isTypeahead) {
            this._blurTypeaheadInput();
        }
    }

    openKey(event: KeyboardEvent, create = false) {
        if (create && this._testKey(event, ['Enter'])) {
            this.createAndAdd(event);
            return;
        }
        if (this._testKey(event, this.nativeKeyboard() && !this.multiple() ? OPEN_KEYS_NATIVE : OPEN_KEYS)) {
            this.toggleOpenAndClose(true, true, event);
            event.preventDefault();
            return;
        }
        if (this.nativeKeyboard() && !this.multiple() && this._testKey(event, CLOSE_KEYS_NATIVE)) {
            this.updateScrollFromOption(this.select2Option);
            this.keyDown(event, create);
            return;
        }
        this._closeOnKey(event);
    }

    private _closeOnKey(event: KeyboardEvent) {
        if (this._testKey(event, CLOSE_KEYS) && this.isOpen) {
            this.toggleOpenAndClose();
            this._onTouched();
        }
    }

    private _shouldKeyDownOnOpen(changeEmit: boolean, event?: KeyboardEvent): boolean {
        return !!(this.isSearchboxHidden && !changeEmit && event);
    }

    private _handleOnOpenAction(onOpenAction: any, event?: KeyboardEvent) {
        if (onOpenAction) {
            this.keyDown(event!);
        }
    }

    private _scrollToInitialOption() {
        if (this.selectedOption) {
            const option = Array.isArray(this.selectedOption) ? this.selectedOption[0] : this.selectedOption;
            this.updateScrollFromOption(option);
            return;
        }
        if (this.resultsElement) {
            this.resultsElement.scrollTop = 0;
        }
    }

    searchUpdate(e: Event) {
        const previousText = this.searchText;
        this.searchText = (e.target as HTMLInputElement).value;
        // In typeahead mode: only react when the text actually changed, so that
        // navigation keys (arrows, Tab…) or a plain focus do not reopen the dropdown.
        const textChanged = this.searchText !== previousText;
        if (this._isTypeahead && !textChanged) {
            return;
        }
        if (!this.customSearchEnabled()) {
            this.updateFilteredData();
        } else {
            this.search.emit({
                component: this,
                value: this._value,
                search: this.searchText,
                data: this._data,
                filteredData: (data: Select2Data) => {
                    this.filteredData.set(data);
                },
            });
        }
        // In typeahead mode: open the dropdown while typing (if not already open)
        if (this._isTypeahead && !this.isOpen && this.searchText.length > 0) {
            this.isOpen = true;
            this.triggerRect();
            this.cdkConnectedOverlay().overlayRef?.updatePosition();
            this.open.emit(this);
            this._changeDetectorRef.markForCheck();
        } else if (this._isTypeahead && this.isOpen && this.searchText.length === 0) {
            // Close dropdown when input is cleared
            this.isOpen = false;
            this.close.emit(this);
            this._changeDetectorRef.markForCheck();
        }
    }

    isSelected(option: Select2Option) {
        if (this.multiple() && Array.isArray(this.selectedOption)) {
            // Called for every rendered option on every check: O(1) lookup instead of O(selection)
            return this._selectedValues(this.selectedOption).has(option.value) ? 'true' : 'false';
        }
        return Select2Utils.isSelected(this.selectedOption, option, this.multiple());
    }

    /**
     * Set of the selected values, memoized per selection array and length. The selection is
     * mutated in place (push/splice), so the cache is also dropped on every ngDoCheck: a template
     * pass therefore never sees a stale set, even after same-length mutations.
     */
    private _selectedValues(options: Select2Option[]): Set<Select2Value> {
        const cache = this._selectedValuesCache;
        if (cache?.options === options && cache.length === options.length) {
            return cache.values;
        }
        const values = new Set(options.map(op => op.value));
        this._selectedValuesCache = { options, length: options.length, values };
        return values;
    }

    isDisabled(option: Select2Option) {
        return option.disabled ? 'true' : 'false';
    }

    removeSelection(e: MouseEvent | KeyboardEvent | Event, option: Select2Option) {
        if (this.readonly() || this.disabledState) {
            return;
        }

        Select2Utils.removeSelection(this.selectedOption, option);

        if (this.multiple() && this.hideSelectedItems()) {
            this.updateFilteredData();
        }

        const value = (this.selectedOption as Select2Option[]).map(op => op.value);

        if (this._control) {
            this._onChange(value);
        } else {
            this._value = value;
        }

        this.updateEvent(value);
        this.removeOption.emit({
            component: this,
            value: value,
            removedOption: option,
        });

        e.preventDefault();
        e.stopPropagation();

        if (this.isOpen) {
            this._focusSearchbox();
        } else {
            this._focus(true);
        }
    }

    /**
     * Sets the model value. Implemented as part of ControlValueAccessor.
     * @param value
     */
    writeValue(value: any) {
        this.selectedOption = null;
        if (this._isTypeahead) {
            // In typeahead mode: value is raw text — display it and filter suggestions
            this.innerSearchText = value ?? '';
            this.updateFilteredData();
            if (this.testValueChange(this._value, value)) {
                this._value = value;
            }
        } else {
            this._setSelectionByValue(this.multiple() ? (value ?? []) : value);
            if (this.testValueChange(this._value, value)) {
                this._value = value;
            }
        }
    }

    /**
     * Saves a callback function to be invoked when the select's value
     * changes from user input. Part of the ControlValueAccessor interface
     * required to integrate with Angular's core forms API.
     *
     * @param fn Callback to be triggered when the value changes.
     */
    registerOnChange(fn: (value: any) => void): void {
        this._onChange = fn;
    }

    /**
     * Saves a callback function to be invoked when the select is blurred
     * by the user. Part of the ControlValueAccessor interface required
     * to integrate with Angular's core forms API.
     *
     * @param fn Callback to be triggered when the component has been touched.
     */
    registerOnTouched(fn: () => void): void {
        this._onTouched = fn;
    }

    /**
     * Sets whether the component should be disabled.
     * Implemented as part of ControlValueAccessor.
     * @param isDisabled
     */
    setDisabledState(isDisabled: boolean) {
        this._disabled = isDisabled;
        if (this.disabledState && this.isOpen) {
            this.isOpen = false;
            this.close.emit(this);
            this._changeDetectorRef.markForCheck();
        }
    }

    onScroll(way: 'up' | 'down') {
        this.scroll.emit({
            component: this,
            way,
            search: this.innerSearchText,
            data: this._data,
        });
    }

    private _setupScrollListener(): void {
        const el = this.resultsElement;
        if (!el || !this.infiniteScroll()) {
            return;
        }

        this.toObservable.add(
            fromEvent(el, 'scroll')
                .pipe(debounceTime(this.infiniteScrollThrottle()))
                .subscribe(() => this._onScrollEvent(el.scrollTop, el.clientHeight, el.scrollHeight)),
        );
    }

    _onScrollEvent(scrollTop: number, clientHeight: number, scrollHeight: number): void {
        const threshold = (scrollHeight * this.infiniteScrollDistance()) / 10;

        if (scrollTop + clientHeight >= scrollHeight - threshold) {
            this.onScroll('down');
        } else if (scrollTop <= threshold) {
            this.onScroll('up');
        }
    }

    drop(event: CdkDragDrop<string[], string[], any>) {
        if (Array.isArray(this.selectedOption)) {
            moveItemInArray(this.selectedOption, event.previousIndex, event.currentIndex);
            const value = this.selectedOption.map(e => e.value);
            this.writeValue(value);
            this._value = value;
            this.updateEvent(value);
        }
    }

    _isErrorState(): boolean {
        const isInvalid = this._control?.invalid;
        const isTouched = this._control?.touched;
        const isSubmitted = this._isFormSubmitted();
        return !!(isInvalid && (isTouched || isSubmitted));
    }

    private _isFormSubmitted(): boolean {
        if (this._parentFormGroup) {
            return this._parentFormGroup.submitted;
        }
        if (this._parentForm) {
            return this._parentForm.submitted;
        }
        return false;
    }

    _selectionOverrideLabel() {
        const selectionOverride = this.selectionOverride();
        if (typeof selectionOverride === 'function') {
            return selectionOverride({
                size: this.optionsSize(),
                options: Array.isArray(this.selectedOption)
                    ? this.selectedOption
                    : this.selectedOption
                      ? [this.selectedOption]
                      : null,
            });
        } else if (typeof selectionOverride === 'string') {
            return selectionOverride.replaceAll('%size%', `${this.optionsSize()}`);
        }
        return undefined;
    }

    getElementId(elt: Select2Group | Select2Option | null): string | null {
        if (!elt) {
            return elt;
        } else if (elt.id) {
            return elt.id;
        }

        const [i, j] = this._getElementPath(elt);
        elt.id = `${this.id()}-option${this._toSuffix(i)}${this._toSuffix(j)}`;
        return elt.id;
    }

    private _toSuffix(index: number | undefined): string {
        if (index !== undefined) {
            return `-${index}`;
        }
        return '';
    }

    _getElementPath(elt: Select2Group | Select2Option): number[] {
        for (let i = 0; i < this._data.length; i++) {
            const optionOrGroup = this._data[i];

            if (optionOrGroup === elt) {
                return [i];
            } else if (Select2Utils.isGroup(optionOrGroup)) {
                const j = optionOrGroup.options.findIndex(o => o === elt);
                if (j >= 0) {
                    return [i, j];
                }
            }
        }

        return [];
    }

    _toGroup(group: Select2Option | Select2Group) {
        return group as Select2Group;
    }

    _toOption(option: Select2Option | Select2Group) {
        return option as Select2Option;
    }

    private updateEvent(value: Select2UpdateValue) {
        this.update.emit({
            component: this,
            value: value,
            options: Array.isArray(this.selectedOption)
                ? this.selectedOption
                : this.selectedOption
                  ? [this.selectedOption]
                  : null,
        });
    }

    private optionsSize() {
        return Array.isArray(this.selectedOption) ? this.selectedOption.length : this.selectedOption ? 1 : 0;
    }

    private addItem(value: string): Select2Option {
        let item = Select2Utils.getOptionByValue(this._data, value);
        if (!item) {
            item = {
                value,
                label: value,
            };
            this._data.push(item);
        }
        return item;
    }

    private createAndAdd(e: KeyboardEvent) {
        const value = (e.target as HTMLInputElement).value;
        if (value.trim()) {
            (e.target as HTMLInputElement).value = '';
            this.searchText = '';
            const item = this.addItem(value.trim());
            this.click(item);
            this.updateFilteredData();

            const options: Select2Option[] = Array.isArray(this.selectedOption)
                ? this.selectedOption
                : [this.selectedOption!];

            this.autoCreateItem.emit({
                value: item,
                component: this,
                options,
            });
        }
        this.stopEvent(e);
    }

    private moveUp(times = 1) {
        for (let i = 0; i < times; i++) {
            this.updateScrollFromOption(Select2Utils.getPreviousOption(this.filteredData()!, this.hoveringOption()));
        }
    }

    private moveDown(times = 1) {
        for (let i = 0; i < times; i++) {
            this.updateScrollFromOption(Select2Utils.getNextOption(this.filteredData()!, this.hoveringOption()));
        }
    }

    private moveStart() {
        this.updateScrollFromOption(Select2Utils.getFirstOption(this.filteredData()!));
    }

    private moveEnd() {
        this.updateScrollFromOption(Select2Utils.getLastOption(this.filteredData()!));
    }

    private updateScrollFromOption(option: Select2Option | null) {
        if (option) {
            this.hoveringOption.set(option);
            // Match on the rendered id: reading innerText would force a layout per option
            const id = this.getElementId(option);
            const domElement = this.results().find(r => r.nativeElement.id === id);
            if (domElement && this.resultsElement) {
                const resultClientRect = this.resultsElement.getBoundingClientRect();
                const eltClientRect = domElement.nativeElement.getBoundingClientRect();

                if (eltClientRect.bottom > resultClientRect.bottom) {
                    // Needs element scroll to bottom
                    this.resultsElement.scrollTop += eltClientRect.bottom - resultClientRect.bottom;
                } else if (resultClientRect.top > eltClientRect.top) {
                    // Needs element scroll to top
                    this.resultsElement.scrollTop += eltClientRect.top - resultClientRect.top;
                }
            }
        }
    }

    private selectByEnter(close: boolean = false) {
        const hoveringOption = this.hoveringOption();
        if (hoveringOption) {
            this.select(hoveringOption, true, close);
        }
    }

    /**
     * Typeahead mode: on Enter, if the user has navigated to a suggestion with
     * the arrow keys, pick that suggestion (its label fills the input).
     * Otherwise validate the raw typed text. Then close the dropdown.
     */
    private _validateTypeaheadText() {
        const hoveringOption = this.hoveringOption();
        if (hoveringOption) {
            // A suggestion is highlighted: select it (fills the input with its label).
            this.select(hoveringOption, true, true);
            this.hoveringOption.set(null);
            return;
        }

        const currentText = this.innerSearchText;
        if (this.testDiffValue(this._value, currentText)) {
            this._value = currentText;
            this._onChange(currentText);
            this.updateEvent(currentText);
        }
        if (this.isOpen) {
            this.isOpen = false;
            this.close.emit(this);
            this._changeDetectorRef.markForCheck();
        }
    }

    private _testKey(event: KeyboardEvent, refs: (string | KeyInfo)[] = []): boolean {
        const { key, altKey } = event;
        return refs.some(ref => {
            if (typeof ref === 'string') {
                return ref === key;
            } else {
                return key === ref.key && altKey === ref.altKey;
            }
        });
    }

    /**
     * Sets the selected option based on a value. If no option can be
     * found with the designated value, the select trigger is cleared.
     */
    private _setSelectionByValue(value: any | any[]): void {
        if (this.selectedOption || (value !== undefined && value !== null)) {
            const isArray = Array.isArray(value);
            if (this.multiple() && value && !isArray) {
                throw new Error('Non array value.');
            } else if (this._data) {
                if (this.multiple()) {
                    if (!Array.isArray(this.selectedOption)) {
                        this.selectedOption = []; // if value is null, then empty option and return
                    }
                    if (isArray) {
                        this._preselectArrayValue(value);
                    } else if (value === null) {
                        // fix if value is null
                        this._value = [];
                        this.reset();
                        this.select(null, false);
                        this.updateEvent(this._value);
                    }
                } else {
                    this._value = value;
                    this.select(Select2Utils.getOptionByValue(this._data, this._value), this.isOpen, false);
                }
            } else if (this._control) {
                this._control.viewToModelUpdate(value);
            }

            this._changeDetectorRef.markForCheck();
        }
    }

    private _preselectArrayValue(value: any[]) {
        const items = Select2Utils.getOptionsByValue(this._data, value, this.multiple()) as Select2Option[];
        if (items.length) {
            // Same toggle semantics as calling select(item, false) for each item, but the side
            // effects (filtering, onChange) run once instead of once per value: O(n) not O(n²).
            const selection = new Map<Select2Value, Select2Option>();
            // _setSelectionByValue always initializes the selection to an array before calling here
            for (const option of this.selectedOption as Select2Option[]) {
                selection.set(option.value, option);
            }
            for (const item of items) {
                if (selection.has(item.value)) {
                    selection.delete(item.value);
                } else {
                    selection.set(item.value, item);
                }
            }
            this.selectedOption = [...selection.values()];
            if (this.hideSelectedItems()) {
                this.updateFilteredData();
            }
            if (this._control) {
                this._onChange([...selection.keys()]);
            }
        }
        this._value ??= value;

        if (this.testDiffValue(this._value, value)) {
            this.updateEvent(value);
        }
    }

    /** Does some manual dirty checking on the native input `value` property. */
    private _dirtyCheckNativeValue() {
        const newValue = this.value();

        if (this._previousNativeValue !== newValue) {
            this._previousNativeValue = newValue;
            this._stateChanges.next();
        }
    }

    private _focusSearchbox(focus = true) {
        if (!this.isSearchboxHidden) {
            setTimeout(() => {
                const searchInput = this.searchInput();
                if (searchInput && searchInput.nativeElement && focus) {
                    searchInput.nativeElement.focus();
                }
            });
        }
    }

    private _focusTypeaheadInput(focus = true) {
        if (focus) {
            setTimeout(() => {
                const typeaheadInput = this.typeaheadInput();
                if (typeaheadInput && typeaheadInput.nativeElement) {
                    typeaheadInput.nativeElement.focus();
                }
            });
        }
    }

    /**
     * Typeahead mode: move focus from the input onto the results listbox so
     * keyboard navigation is driven by the list (ARIA combobox pattern). The
     * focus stays inside the component/overlay, so focusout does not close it.
     */
    private _blurTypeaheadInput() {
        const results = this.resultsElement;
        if (results) {
            results.focus();
        }
    }

    private _focus(state: boolean, options?: FocusOptions) {
        if (state) {
            let eltToFocus: HTMLElement;
            if (this._isTypeahead) {
                // In typeahead mode the input is always rendered, so it is safe to assert.
                eltToFocus = this.typeaheadInput()!.nativeElement;
            } else if (!this.isSearchboxHidden && this.isOpen) {
                eltToFocus = this.searchInput()!.nativeElement;
            } else {
                eltToFocus = this.selection().nativeElement;
            }
            if (document.activeElement !== eltToFocus) {
                eltToFocus.focus(options);
            }
        } else {
            const selectionRef = this.selection();
            const searchRef = this.searchInput();
            const typeaheadRef = this.typeaheadInput();
            const selectionEl = selectionRef ? selectionRef.nativeElement : null;
            const searchEl = searchRef ? searchRef.nativeElement : null;
            const typeaheadEl = typeaheadRef ? typeaheadRef.nativeElement : null;
            if (
                document.activeElement === selectionEl ||
                document.activeElement === searchEl ||
                document.activeElement === typeaheadEl
            ) {
                (document.activeElement as HTMLElement).blur();
            }
        }

        this._updateFocusState(state);
    }

    private _isAbobeOverlay(): boolean {
        const listPosition = this.listPosition();
        const overlayPosition = this._overlayPosition();
        return this.overlay() && overlayPosition && listPosition === 'auto'
            ? overlayPosition === 'top'
            : listPosition === 'above';
    }

    _updateFocusState(state: boolean) {
        if (!state && this.focused) {
            this.focused = state;
            this.blur.emit(this);
        } else if (state && !this.focused) {
            this.focused = state;
            this.focus.emit(this);
        }
    }
}
