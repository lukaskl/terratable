# Component Styling & Positioning Guide

## Core Rule

**Extrinsic** styling (how an element sits in its parent's layout) is controlled by the **parent**.  
**Intrinsic** styling (how an element looks and lays out its own children) is owned by the **component**.

> Mental test: *"If I move this component elsewhere, does this class still make sense?"*
> Yes → intrinsic. No → extrinsic.

---

## Extrinsic Classes (parent-controlled)

| Category       | Examples                                                        |
| -------------- | --------------------------------------------------------------- |
| Sizing         | `w-*` `h-*` `min-w-*` `max-w-*` `min-h-*` `max-h-*` `size-*` |
| Margin         | `m-*` `mx-*` `my-*` `mt-*` `mb-*` `ml-*` `mr-*`              |
| Flex child     | `flex-1` `flex-none` `grow-*` `shrink-*` `basis-*` `self-*`   |
| Grid child     | `col-span-*` `col-start-*` `row-span-*` `row-start-*`         |
| Positioning    | `absolute` `relative` `fixed` `sticky` `inset-*` `top-*` etc. |
| Order          | `order-*`                                                       |

## Intrinsic Classes (component-owned)

| Category        | Examples                                                    |
| --------------- | ----------------------------------------------------------- |
| Padding         | `p-*` `px-*` `py-*`                                        |
| Internal layout | `flex` `grid` `flex-col` `gap-*` `items-*` `justify-*`     |
| Visual          | `bg-*` `border-*` `rounded-*` `shadow-*` `opacity-*`       |
| Typography      | `text-*` `font-*` `leading-*` `tracking-*`                 |
| Overflow        | `overflow-*`                                                |
| Interactivity   | `cursor-*` `transition-*` `animate-*`                      |

---

## It's All Relative

Remember that "extrinsic" and "intrinsic" are relative terms based on context. While a component shouldn't dictate its own extrinsic sizing, it absolutely dictates the sizing and placement of its internal children.

When your component renders another component inside it, **your component is the parent**. Therefore, it is perfectly valid (and expected) to pass extrinsic classes down to them:

```tsx
function InfoCard({ title, className, ...rest }: InfoCardProps) {
  return (
    <div className={cn('rounded-lg bg-white p-4 shadow-sm', className)} {...rest}>
      {title}
      {/* InfoCard is the parent here, so it controls the Icon's extrinsic sizing */}
      <Icon type="info" className="h-4 w-4" />
    </div>
  )
}
```

---


## Component Contract

### 1. Extend the root element's props

For native elements:

```tsx
interface InfoCardProps extends React.ComponentProps<'div'> {
  title: string
}
```

For custom components, extend their props instead:

```tsx
interface FeatureCardProps extends CardProps {
  icon: React.ReactNode
}
```

### 2. Spread `...rest` and merge `className` on the root element

```tsx
function InfoCard({ title, className, ...rest }: InfoCardProps) {
  return (
    <div className={cn('rounded-lg bg-white p-4 shadow-sm', className)} {...rest}>
      {title}
    </div>
  )
}
```

`className` goes **last** in `cn()` so `tailwind-merge` lets the parent override extrinsic classes.

### 3. Parent controls placement, component controls appearance

```tsx
<div className="grid grid-cols-3 gap-4">
  <InfoCard className="col-span-2 h-48" title="First" />
  <InfoCard className="h-48" title="Second" />
</div>
```

---

## Sizing Nuance: Sensible Defaults Are OK

Components **may** define a default intrinsic size when the component has a natural dimension — the parent can always override it via `className` and `tailwind-merge`.

```tsx
function Avatar({ className, ...rest }: AvatarProps) {
  return <img className={cn('size-8 rounded-full', className)} {...rest} />
}

// Parent overrides when needed:
<Avatar className="size-14" />
```

Use your judgment: an `<Avatar />` has a natural size; a `<Card />` typically doesn't. When in doubt, **don't** set a default width/height — let the parent decide. A component with no intrinsic size is almost always fine.

---

## Quick Checklist

- [ ] Component accepts `className` and `...rest`
- [ ] Props interface extends the root element's props
- [ ] `cn(intrinsic, className)` — passed className is last
- [ ] Sizing classes inside a component are only sensible defaults, overridable by the parent
- [ ] Parent provides all contextual sizing, margin, and placement classes