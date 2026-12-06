import { account } from './en/account'
import { admin } from './en/admin'
import { business } from './en/business'
import { common } from './en/common'
import { customer } from './en/customer'
import { site } from './en/site'

/** English catalogue. Albanian (sq) must provide the same shape. */
export const en = { common, site, customer, account, business, admin }
export type Messages = typeof en
