import common from "./common.ts";
import nav from "./nav.ts";
import settings from "./settings.ts";
import sync from "./sync.ts";
import app from "./app.ts";
import overview from "./overview.ts";
import units from "./units.ts";
import sports from "./sports.ts";
import activity from "./activity.ts";
import run from "./run.ts";
import zones from "./zones.ts";
import ride from "./ride.ts";
import hike from "./hike.ts";
import swim from "./swim.ts";
import climb from "./climb.ts";
import strength from "./strength.ts";
import calendar from "./calendar.ts";
import workout from "./workout.ts";
import library from "./library.ts";
import sleep from "./sleep.ts";
import stress from "./stress.ts";
import heart from "./heart.ts";
import map from "./map.ts";
import profile from "./profile.ts";
import records from "./records.ts";
import chat from "./chat.ts";
import main from "./main.ts";
import share from "./share.ts";
import compare from "./compare.ts";
import widget from "./widget.ts";

/**
 * English, the source every other language is translated from. A key added
 * here is a type error in every other language until it is translated there,
 * so `npm run build` is what catches a missing one; `npm run test:i18n` checks
 * that what each translation says keeps the same placeholders and tags.
 */
const en = {
  ...common,
  ...nav,
  ...settings,
  ...sync,
  ...app,
  ...overview,
  ...units,
  ...sports,
  ...activity,
  ...run,
  ...zones,
  ...ride,
  ...hike,
  ...swim,
  ...climb,
  ...strength,
  ...calendar,
  ...workout,
  ...library,
  ...sleep,
  ...stress,
  ...heart,
  ...map,
  ...profile,
  ...records,
  ...chat,
  ...main,
  ...share,
  ...compare,
  ...widget,
};

export default en;
