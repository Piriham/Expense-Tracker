const {withNativeWind} = require('nativewind/metro');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

const config = mergeConfig(getDefaultConfig(__dirname), {});

module.exports = withNativeWind(config, {
 input: "./global.css"
});
