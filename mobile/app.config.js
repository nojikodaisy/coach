// Le numéro de build vient de GitHub Actions (BUILD_NUMBER) : chaque APK publié
// a un numéro plus grand, l'appli s'en sert pour proposer la mise à jour.
module.exports = ({ config }) => {
  const build = Number(process.env.BUILD_NUMBER || 1);
  return {
    ...config,
    version: '1.0.' + build,
    android: { ...config.android, versionCode: build },
  };
};
