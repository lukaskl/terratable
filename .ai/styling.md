# Tooling

We are using Tailwind CSS (version 4.x) for styling. Contrary to Tailwind CSS 3.x, Tailwind CSS 4.x does not support tailwind.config.\* file. Do not attempt to search for it - you will not find it.

Tailwind CSS 4.x is configured via src/styles/globals.css file.

# Design Theme and tokens

Theme tokens are defined in src/styles/theming.css.
These tokens are extracted from Figma design file (e.g. from https://www.figma.com/design/EtYbxXQaefKwnVSYdGxabx/Product-design?node-id=2082-1587&m=dev).

Once we will implement components, pages, views, etc. from the design file, we will want to use these tokens instead of hardcoding colors, font sizes, spacings, etc.

If we will encounter any design tokens that are not defined in src/styles/theming.css, you should stop editing the file and suggest how we want to update src/styles/theming.css.

# Guidelines

- Defining new components prefer to accept className component and pass it to the root element (using `cn` util)
- `bg-opacity` is no longer available, we need to use variables to achieve similar results, e.g. `bg-black/[var(--bg-opacity)] [--bg-opacity:50%]`
- There is no tailwind.config.\* for Tailwind v4 and we are using v4
- We should prefer to define styles (meaning to use Tailwind classes) closer to the component, not in the parent component. Meaning:
  - We should place generic (common / reusable styles) in our styles in the @workspace/base package
  - If necessary, we should override these styles in the @workspace/domain package
  - We should avoid defining styles in the @workspace/dashboard package
  - prefer using flex instead of w-full, h-full, etc.
  - prefer using gap-* instead of margin for spacing between elements
  - If the component has a border, chances are that it should be a Card component
  - If the component has a background color, chances are that it should be a Card component
  - If figma file has an absolute position, we should avoid using absolute position in our code. Instead, we should use flex, grid, etc. to achieve the same layout or similar layout. If in doubt please stop and ask.
  - if figma file has a fixed width or height, we should avoid using fixed width or height in our code. Instead, we should use relative widths, such as flex.

## className Prop Handling

When creating components that accept a `className` prop, it's crucial to handle the prop destructuring order correctly to avoid className overriding issues.

**❌ Incorrect - className gets overridden:**
```tsx
export function MyCard(props: MyCardProps) {
  const { badgeData, ...restProps } = props

  return (
    <Card className="gap-2 h-full py-3" {...restProps}>
      {/* className from restProps will override the hardcoded className */}
    </Card>
  )
}
```

**✅ Correct - properly merge classNames:**
```tsx
export function MyCard(props: MyCardProps) {
  const { badgeData, className, ...restProps } = props

  return (
    <Card className={cn('gap-2 h-full py-3', className)} {...restProps}>
      {/* className is properly merged using cn() utility */}
    </Card>
  )
}
```

**Key points:**
- Always destructure `className` explicitly from props
- Use `cn()` utility to merge base classes with passed className
- Place the passed `className` as the second argument to `cn()` so it can override base classes when needed

# Figma Implementation

For detailed guidelines on implementing designs from Figma files, see `.ai/figma.md`.

## Component Variants Over Manual Styling

When using existing components from the design system, **always prefer component variants over manual color/style overrides**:

**✅ Correct - Use component variants:**
```tsx
function PeriodButton({ selected }: { selected: boolean }) {
  return (
    <Card variant={selected ? 'primary' : 'default'} className="px-2 py-1">
      Period
    </Card>
  )
}
```

**❌ Incorrect - Manual color overrides:**
```tsx
function PeriodButton({ selected }: { selected: boolean }) {
  return (
    <Card 
      className={cn(
        'px-2 py-1',
        selected ? 'bg-brand-main text-white' : 'bg-white text-gray-900'
      )}
    >
      Period
    </Card>
  )
}
```

**Key benefits:**
- ✅ Maintains design system consistency
- ✅ Automatically inherits future variant updates
- ✅ Cleaner, more maintainable code
- ✅ Reduces risk of design inconsistencies

**When to use variants:**
- Component has predefined variants that match your use case
- Different states (active/inactive, primary/secondary, etc.)
- Component supports the visual appearance you need through variants

**When manual styling is acceptable:**
- Component doesn't have appropriate variants
- Need spacing, sizing, or layout adjustments (not colors/backgrounds)
- Adding component-specific styling that doesn't conflict with variant styling

## Flex Over Height-based Layouts

Prefer flex patterns with `flex-1` over height-based layouts with `h-full` for better flexibility:

**✅ Preferred - Flex approach:**
```tsx
<div className="min-h-[420px] flex flex-col">
  <div className="flex-1">
    Content that grows to fill space
  </div>
</div>
```

**❌ Avoid - Height-based approach:**
```tsx
<div className="h-[420px]">
  <div className="h-full">
    Content that requires fixed parent height
  </div>
</div>
```

**Key advantages:**
- ✅ Works with `min-height` constraints (allows growth)
- ✅ More predictable with dynamic content
- ✅ Better space distribution
- ✅ Easier to maintain

**When to use each:**
- **`flex-1`**: For containers that should grow/shrink and fill available space
- **`h-full`**: Only when you need exact height matching and parent has explicit height
- **`min-h-*`**: With flex parents for minimum height constraints that allow growth

# Icons / Media

## Using Icons

Always use the `Icon` component from `@workspace/base` with the `kind` prop:

```tsx
import { Icon } from '@workspace/base'

function MyComponent() {
  return <Icon kind="PaperNews" className="h-6" />
}
```

**✅ Correct - Icon component with name prop:**
```tsx
import { Icon } from '@workspace/base'

function MyComponent() {
  return <Icon kind="PaperNews" className="h-6" />
}
```

**❌ Incorrect - Direct SVG imports:**
```tsx
import PaperNewsIcon from '@workspace/media/paper-news.svg'

function MyComponent() {
  return <PaperNewsIcon className="h-6" />
}
```

## Adding New Icons

For icon extraction from Figma and management guidelines, see `.ai/figma.md`.

When extracting new icons from Figma:

1. **Export SVG files** to `packages/media/assets/default/` directory
2. **Replace all `fill` and `stroke` values** with `"currentColor"` to enable proper theming
3. **Run optimization and build commands** in the `@workspace/media` package:
   ```bash
   rx lint:svgo --fix
   rx build
   ```
4. **Use the new icon** via the Icon component:
   ```tsx
   <Icon kind="YourNewIcon" className="h-6" />
   ```

## Theme Support

Icons support dynamic theming through the `MediaThemeProvider`. The `useMedia()` hook provides access to themed icon components:

```tsx
import { useMedia } from '@workspace/base'

function MyComponent() {
  const Media = useMedia()
  // Media object contains all themed icons
  // But prefer using <Icon kind="..." /> component instead
}
```

For most use cases, use the `<Icon />` component which automatically handles theme context.

# Data Handling

We are building a dynamic app, meaning that nearly all content will have to be received from the backend.

For detailed guidelines on handling static vs dynamic data when implementing from Figma, see `.ai/figma.md`.

**Key principle**: Never change existing dynamic data to static data when updating components.
