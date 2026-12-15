// Types de access-rules.js, pour le frontend TypeScript.
type UserLike = { id: string; role: string } | null | undefined;
type CourseLike = { ownerId: string; published: boolean } | null | undefined;

export declare function isCourseEditor(user: UserLike, course: CourseLike): boolean;
export declare function canSeeCourse(user: UserLike, course: CourseLike): boolean;
export declare function canStudyCourse(user: UserLike, course: CourseLike, enrolled: boolean): boolean;
export declare function createsCycle(
  id: string,
  prerequisites: string[],
  others: { id: string; prerequisites: string[] }[],
): boolean;
export declare function canMessage(
  sender: UserLike,
  recipient: UserLike,
  course: CourseLike,
  enrolledUserIds?: readonly string[],
): boolean;
