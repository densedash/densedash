import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { ChangeDetails } from "@densedash/core";

export interface Option {
  readonly value: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly count?: number;
  readonly disabled?: boolean;
}
interface Definition {
  /** Stable and unique throughout this root. */
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
}
export type Operator<Custom extends string = never> = "in" | "not-in" | Custom;
export interface OperatorOption<Id extends string = string> {
  readonly id: Id;
  readonly label: string;
}
export interface Field<
  Id extends string = string,
  Custom extends string = never,
> extends Definition {
  readonly type: "field";
  readonly id: Id;
  readonly options: readonly Option[];
  /** Replaces the built-ins for this field. Use unique ids. The first is the default. */
  readonly operators?: readonly OperatorOption<Operator<Custom>>[];
}
export interface Group<
  Id extends string = string,
  Custom extends string = never,
> extends Definition {
  readonly type: "group";
  readonly items: readonly Item<Id, Custom>[];
}
export type Item<Id extends string = string, Custom extends string = never> =
  | Field<Id, Custom>
  | Group<Id, Custom>;
export interface Value<Id extends string = string, Custom extends string = never> {
  readonly field: Id;
  readonly values: readonly string[];
  readonly operator: Operator<Custom>;
}
export type ChangeReason = "keyboard" | "pointer" | "remove" | "clear";
export type Page = { kind: "root" } | { kind: "item" | "operator"; id: string };
export type MenuItem =
  | { kind: "branch"; id: string; label: string; icon: ReactNode; page: Page; disabled: boolean }
  | {
      kind: "value";
      id: string;
      label: string;
      icon: ReactNode;
      field: string;
      value: string;
      context: string;
      count: number | undefined;
      disabled: boolean;
    }
  | { kind: "operator"; id: string; label: string; disabled: false };
export interface OpenMenu {
  readonly anchor: HTMLElement;
  readonly page: Page;
}
type AnyItem = Item<string, string>;
type AnyValue = Value<string, string>;

export interface FilterContextValue {
  readonly id: string;
  readonly items: readonly AnyItem[];
  readonly value: readonly AnyValue[];
  readonly open: OpenMenu | null;
  readonly trigger: { current: HTMLElement | null };
  openMenu(menu: OpenMenu): void;
  close(restore: boolean): void;
  change(value: readonly AnyValue[], reason: ChangeReason, event: Event | undefined): boolean;
}
export const FilterContext = createContext<FilterContextValue | null>(null);
export function useFilterContext(): FilterContextValue {
  const context = useContext(FilterContext);
  if (!context) throw new Error("densedash: Filter parts must be rendered inside <Filter.Root>.");
  return context;
}

export function findItem({
  items,
  id,
}: {
  items: readonly AnyItem[];
  id: string;
}): AnyItem | undefined {
  for (const item of items) {
    if (item.id === id) return item;
    if (item.type === "group") {
      const found = findItem({ items: item.items, id });
      if (found) return found;
    }
  }
}
function flatten(items: readonly AnyItem[]): readonly AnyItem[] {
  return items.flatMap((item) =>
    item.type === "group" && !item.disabled ? [item, ...flatten(item.items)] : [item],
  );
}
function branch(item: AnyItem): MenuItem {
  return {
    kind: "branch",
    id: item.id,
    label: item.label,
    icon: item.icon,
    page: { kind: "item", id: item.id },
    disabled: item.disabled === true,
  };
}
function values(field: Field<string, string>): MenuItem[] {
  return field.options.map((option) => ({
    kind: "value",
    id: JSON.stringify([field.id, option.value]),
    label: option.label,
    icon: option.icon ?? field.icon,
    field: field.id,
    value: option.value,
    context: field.label,
    count: option.count,
    disabled: field.disabled === true || option.disabled === true,
  }));
}
export function pageLabel({ items, page }: { items: readonly AnyItem[]; page: Page }): string {
  return page.kind === "root"
    ? "Add filter"
    : page.kind === "operator"
      ? "Operator"
      : (findItem({ items, id: page.id })?.label ?? "Filter");
}
const builtins = [
  { id: "in", label: "is any of" },
  { id: "not-in", label: "is not" },
] as const;

function operatorsFor(item?: AnyItem): readonly OperatorOption[] {
  return item?.type === "field" && item.operators?.length ? item.operators : builtins;
}

export function menuItems({
  items,
  page,
  search,
}: {
  items: readonly AnyItem[];
  page: Page;
  search: string;
}): readonly MenuItem[] {
  const query = search.trim().toLowerCase();
  const item = page.kind === "root" ? undefined : findItem({ items, id: page.id });
  if (item?.disabled) return [];
  if (page.kind === "operator") {
    if (item?.type !== "field") return [];
    return operatorsFor(item)
      .filter(({ label }) => label.toLowerCase().includes(query))
      .map(({ id, label }) => ({ kind: "operator", id, label, disabled: false }));
  }
  if (item?.type === "field")
    return values(item).filter((entry) => entry.label.toLowerCase().includes(query));
  const children = item?.type === "group" ? item.items : page.kind === "root" ? items : [];
  if (!query) return children.map(branch);
  const descendants = flatten(children);
  const branches = descendants
    .filter((entry) => entry.label.toLowerCase().includes(query))
    .map(branch);
  const matches = descendants.flatMap((entry) =>
    entry.type === "field" && !entry.disabled ? values(entry) : [],
  );
  return [...branches, ...matches.filter((entry) => entry.label.toLowerCase().includes(query))];
}

export function toggled({
  items,
  value,
  field,
  option,
}: {
  items: readonly AnyItem[];
  value: readonly AnyValue[];
  field: string;
  option: string;
}): readonly AnyValue[] {
  const current = value.find((entry) => entry.field === field);
  if (!current) {
    const definition = findItem({ items, id: field });
    const operator = operatorsFor(definition)[0]!.id;
    return [...value, { field, values: [option], operator }];
  }
  const selected = current.values.includes(option)
    ? current.values.filter((entry) => entry !== option)
    : [...current.values, option];
  return value.flatMap((entry) =>
    entry.field !== field ? [entry] : selected.length ? [{ ...entry, values: selected }] : [],
  );
}
export function operatorLabel({
  value,
  field,
}: {
  value: AnyValue;
  field: AnyItem | undefined;
}): string {
  const operators = operatorsFor(field);
  if (operators === builtins && value.operator === "in" && value.values.length === 1) return "is";
  return operators.find((item) => item.id === value.operator)?.label ?? value.operator;
}
export type ValueChange<Id extends string, Custom extends string> = (
  value: readonly Value<Id, Custom>[],
  details: ChangeDetails<ChangeReason>,
) => void;
