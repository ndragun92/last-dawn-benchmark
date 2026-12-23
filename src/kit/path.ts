/** Where a file of the page's own folder is. */
export const urlOf = (src: string) => import.meta.env.BASE_URL + src.replace(/^\//, "");
