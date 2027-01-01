import { startApp } from "./js/core/app-shell.js";
import workbuddy from "./js/platforms/workbuddy.js";
import deepseek from "./js/platforms/deepseek.js";
import trae from "./js/platforms/trae.js";
import qoder from "./js/platforms/qoder.js";
import doubaoWork from "./js/platforms/doubao-work.js";
import loomy from "./js/platforms/loomy.js";
import antdigital from "./js/platforms/antdigital.js";
import qiniu from "./js/platforms/qiniu.js";
import ark from "./js/platforms/ark.js";

startApp([
  workbuddy,
  deepseek,
  trae,
  qoder,
  doubaoWork,
  loomy,
  antdigital,
  qiniu,
  ark,
]);
