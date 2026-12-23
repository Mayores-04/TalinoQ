module.exports = {
  dependencies: {
    // Only Android uses this library. iPhone and web sign in through the browser.
    '@react-native-google-signin/google-signin': { platforms: { ios: null } },
  },
};
