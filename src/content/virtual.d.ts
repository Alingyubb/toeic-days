declare module 'virtual:course-index' {
  import type { Course, LessonContent } from '@/content/catalog'
  import type { TestContent } from '@/content/types'

  const course: Course
  export default course
  export const dayLoaders: Record<number, () => Promise<{ default: LessonContent }>>
  export const testLoaders: Record<number, () => Promise<{ default: TestContent }>>
}
