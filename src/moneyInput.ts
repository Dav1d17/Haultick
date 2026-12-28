import { language } from './language'
import { tr } from './i18n'
import type { FormEvent } from 'react'

export const moneyInput = {
  inputMode: 'decimal',
  pattern: '([0-9]+([.][0-9]{0,3})?|[.][0-9]{1,3})',
  placeholder: '0.00',
  get title() { return tr('Enter an amount with up to three decimal places') },
  maxLength: 18,
  onInput({ currentTarget: input }: FormEvent<HTMLInputElement>) {
    const value = input.value.replace(/[٠-٩۰-۹০-৯०-९౦-౯０-９]/g, d => {
      const code = d.charCodeAt(0)
      return String(code - [0xff10, 0xc66, 0x9e6, 0x966, 0x6f0, 0x660].find(zero => code >= zero)!)
    }).replace(/[٫．]/, '.').replace(['es', 'fr', 'pt', 'id', 'de', 'ru', 'vi'].includes(language) ? ',' : '.', '.')
    const limited = value.replace(/^([0-9]*[.][0-9]{3})[0-9]+$/, '$1')
    if (limited !== input.value) input.value = limited
  },
} as const
