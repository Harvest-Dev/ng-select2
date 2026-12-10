import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { Select2Utils } from './select2-utils';

@Pipe({ name: 'highlightText' })
export class Select2HighlightPipe implements PipeTransform {
    private readonly sanitizer = inject(DomSanitizer);

    transform(
        value: string | null | undefined,
        search: string | null | undefined,
        disabled: boolean = false,
    ): SafeHtml | string {
        if (!value || !search || disabled) {
            return value ?? '';
        }
        const result = value.replace(
            Select2Utils.getHighlightPattern(search),
            '<span class="select2-highlight-text">$1</span>',
        );
        return this.sanitizer.bypassSecurityTrustHtml(result);
    }
}
