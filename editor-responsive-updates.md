# Utsushi Responsive Design Updates

## Overview
Utsushi (formerly TEI/OCR Editor) has been updated with comprehensive responsive design improvements to ensure optimal usability across all device sizes, from mobile phones to desktop computers.

## Key Responsive Design Changes

### 1. Main Layout Structure (`apps/editor/app/[locale]/editor/page.tsx`)

**Before:** Fixed horizontal layout with rigid column widths
```css
div className="flex flex-1 overflow-hidden"
  TEITextSection (w-1/3)
  ZonesSection (w-1/6) 
  ImageViewer (flex-1)
```

**After:** Responsive layout with mobile-first approach
```css
div className="flex flex-col lg:flex-row flex-1 overflow-hidden"
  TEITextSection (w-full lg:w-1/3, order-2 lg:order-1)
  ZonesSection (w-full lg:w-1/6, order-3 lg:order-2)
  ImageViewer (flex-1, order-1 lg:order-3, min-h-[50vh] lg:min-h-0)
```

**Mobile Layout Priority:**
1. Image viewer (top) - Most important for annotation work
2. Text content (middle) - For transcription editing
3. Zones list (bottom) - Quick zone selection

### 2. TEI Text Section (`apps/editor/components/tei/TEITextSection.tsx`)

**Responsive Improvements:**
- **Container:** Added `h-full lg:h-auto` for proper mobile height handling
- **Margins:** Responsive margins `m-2 lg:m-4` for better mobile spacing
- **Padding:** Responsive padding `p-3 lg:p-4` throughout
- **Navigation:** Stack page controls vertically on small screens with `flex-col sm:flex-row`
- **Content Area:** Limited mobile height with `max-h-[40vh] lg:max-h-none`
- **Text Layout:** Better text wrapping with `break-words` and `min-w-0`
- **Touch Targets:** Larger touch areas with `touch-manipulation` and increased padding
- **Responsive Icons:** Larger icons on mobile `w-5 h-5 lg:w-4 lg:h-4`
- **Metadata Display:** Hide separators on mobile with `hidden lg:inline`

### 3. Zones Section (`apps/editor/components/tei/ZonesSection.tsx`)

**Mobile Optimizations:**
- **Spacing:** Responsive margins `m-2 lg:m-4` and padding `p-3 lg:p-4`
- **Touch Areas:** Enhanced with `touch-manipulation` class
- **Icons:** Responsive sizing `w-10 h-10 lg:w-12 lg:h-12`
- **Empty State:** Adjusted padding `py-6 lg:py-8` for mobile

### 4. Image Viewer (`apps/editor/components/viewer/ImageViewer.tsx`)

**Control Improvements:**
- **Button Layout:** Flexbox column layout with `flex flex-col gap-2`
- **Positioning:** Responsive positioning `top-2 lg:top-4 right-2 lg:right-4`
- **Button Sizing:** Responsive padding `px-4 lg:px-6 py-2 lg:py-3`
- **Text Sizing:** Responsive text `text-sm lg:text-base`
- **Touch Friendly:** Added `touch-manipulation` for better mobile interaction

### 5. Zone Editor (`apps/editor/components/ZoneEditor.tsx`)

**Control Button Updates:**
- **Layout:** Responsive flex layout `flex-col sm:flex-row gap-2`
- **Positioning:** Mobile-friendly `top-2 lg:top-4 left-2 lg:left-4`
- **Button Sizing:** Responsive `px-3 lg:px-4 py-2` with `text-sm lg:text-base`
- **Touch Targets:** Enhanced with `touch-manipulation`

### 6. Line Edit Form (`apps/editor/components/tei/LineEditForm.tsx`)

**Form Improvements:**
- **Grid Layout:** Single column on mobile `grid-cols-1 lg:grid-cols-2`
- **Input Sizing:** Larger mobile inputs `p-3 lg:p-2` and `p-2 lg:p-1`
- **Text Area:** Increased mobile rows from 2 to 3
- **Touch Areas:** Added `touch-manipulation` to all interactive elements
- **Spacing:** Increased label margins `mb-2` for better mobile spacing

### 7. Header (`apps/editor/components/layout/Header.tsx`)

**Mobile Navigation:**
- **Hamburger Menu:** Added mobile menu toggle with hamburger icon
- **Responsive Layout:** Hide desktop menu on mobile, show mobile menu when toggled
- **File Info:** Hide file path on small screens, show in mobile menu
- **Button Layout:** Full-width mobile buttons with enhanced padding
- **Touch Friendly:** All buttons optimized for touch with proper sizing
- **Current File Display:** Dedicated mobile layout in collapsible menu

## Technical Implementation Details

### Tailwind CSS Breakpoints Used
- **`lg:`** - 1024px and above (desktop)
- **`sm:`** - 640px and above (tablet)
- **No prefix** - Mobile-first (default styling)

### Touch Optimization
- **`touch-manipulation`** - Added to all interactive elements for better touch response
- **Larger tap targets** - Minimum 44px touch targets following accessibility guidelines
- **Proper spacing** - Adequate spacing between touch elements

### Layout Strategy
- **Mobile-first approach** - Base styles target mobile, enhanced for desktop
- **CSS Grid/Flexbox** - Used for responsive layouts that adapt to screen size
- **Order control** - Different visual hierarchy for mobile vs desktop
- **Content prioritization** - Most important content (image) shown first on mobile

### Performance Considerations
- **Height constraints** - Limited mobile panel heights to prevent scrolling issues
- **Responsive images** - Proper image container sizing for mobile
- **Smooth transitions** - Maintained consistent transition timing across breakpoints

## Browser Support
These responsive improvements are compatible with:
- Modern mobile browsers (iOS Safari, Chrome Mobile)
- Tablet browsers
- Desktop browsers
- Supports both portrait and landscape orientations

## Accessibility Features
- **Touch targets** meet WCAG 2.1 minimum size requirements (44x44px)
- **Keyboard navigation** preserved across all breakpoints
- **Screen reader friendly** with proper semantic structure
- **Color contrast** maintained in responsive design

## Testing Recommendations
1. Test on actual mobile devices (not just browser dev tools)
2. Test in both portrait and landscape orientations
3. Verify touch interactions work smoothly
4. Check text readability at different zoom levels
5. Ensure all functionality is accessible on mobile