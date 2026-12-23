/** Browsers inside chat and social apps: storage is unreliable and Google blocks sign-in there. */
export const isInAppBrowser = (ua: string): boolean => /Zalo|FBAN|FBAV|Instagram|Line\//.test(ua);
