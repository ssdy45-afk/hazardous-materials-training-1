export const IS_LOCAL_FILE =
  typeof window !== "undefined" && window.location.protocol === "file:";

export const IS_ADMIN_BUILD = import.meta.env.VITE_BUILD_MODE === "admin";

// Admin review features activate ONLY in the local admin build opened over file://
export const IS_ADMIN_REVIEW = IS_ADMIN_BUILD && IS_LOCAL_FILE;
