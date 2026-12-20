// Expo's default Metro setup, plus one exclusion.
// https://docs.expo.dev/guides/customizing-metro
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// panel/ is the admin website (Next.js) with its own node_modules and build output.
// The phone app never imports from it, so Metro need not crawl or watch it.
const panel = new RegExp(`^${escape(path.join(__dirname, "panel"))}[\\\\/]`);

config.resolver.blockList = [...[config.resolver.blockList].flat(), panel];

module.exports = config;
