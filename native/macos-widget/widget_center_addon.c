// heracles-widget.node: the Node-API face of WidgetCenterBridge.swift, loaded by
// electron/macWidget.ts in the main process.
//
//   reloadAllTimelines(): void
//   currentConfigurations(): Promise<{ ok: boolean, text: string }>
//
// WidgetKit answers currentConfigurations on a queue of its own; a thread-safe
// function carries the answer back to the JavaScript thread. A promise WidgetKit
// never answers stays pending (the caller times it out) and keeps nothing alive.
#include <node_api.h>
#include <stdlib.h>
#include <string.h>

typedef void (*heracles_configurations_callback)(void *context, int failed, const char *text);
extern void heracles_widget_reload_all_timelines(void);
extern void heracles_widget_current_configurations(void *context,
                                                   heracles_configurations_callback callback);

typedef struct {
  napi_deferred deferred;
  napi_threadsafe_function tsfn;
} Request;

typedef struct {
  int failed;
  char *text;
} Answer;

#define CHECK(env, call)                                          \
  do {                                                            \
    if ((call) != napi_ok) {                                      \
      napi_throw_error((env), NULL, "heracles-widget: " #call);  \
      return NULL;                                                \
    }                                                             \
  } while (0)

static void free_answer(Answer *answer) {
  if (answer == NULL) return;
  free(answer->text);
  free(answer);
}

static void finalize_request(napi_env env, void *data, void *hint) {
  (void)env;
  (void)hint;
  free(data);
}

// On the JavaScript thread. env is NULL when the environment is going away.
static void settle(napi_env env, napi_value js_callback, void *context, void *data) {
  (void)js_callback;
  Request *request = context;
  Answer *answer = data;
  if (env != NULL) {
    napi_value result, ok, text;
    if (napi_create_object(env, &result) == napi_ok &&
        napi_get_boolean(env, answer->failed == 0, &ok) == napi_ok &&
        napi_create_string_utf8(env, answer->text, NAPI_AUTO_LENGTH, &text) == napi_ok &&
        napi_set_named_property(env, result, "ok", ok) == napi_ok &&
        napi_set_named_property(env, result, "text", text) == napi_ok) {
      napi_resolve_deferred(env, request->deferred, result);
    }
  }
  free_answer(answer);
  napi_release_threadsafe_function(request->tsfn, napi_tsfn_release);
}

// On WidgetKit's queue.
static void on_configurations(void *context, int failed, const char *text) {
  Request *request = context;
  Answer *answer = malloc(sizeof *answer);
  if (answer == NULL) return;
  answer->failed = failed;
  answer->text = strdup(text != NULL ? text : "");
  if (answer->text == NULL ||
      napi_call_threadsafe_function(request->tsfn, answer, napi_tsfn_nonblocking) != napi_ok) {
    free_answer(answer);
  }
}

static napi_value reload_all_timelines(napi_env env, napi_callback_info info) {
  (void)env;
  (void)info;
  heracles_widget_reload_all_timelines();
  return NULL;
}

static napi_value current_configurations(napi_env env, napi_callback_info info) {
  (void)info;
  Request *request = calloc(1, sizeof *request);
  if (request == NULL) {
    napi_throw_error(env, NULL, "heracles-widget: out of memory");
    return NULL;
  }
  napi_value promise, name;
  if (napi_create_promise(env, &request->deferred, &promise) != napi_ok) {
    free(request);
    napi_throw_error(env, NULL, "heracles-widget: napi_create_promise");
    return NULL;
  }
  CHECK(env, napi_create_string_utf8(env, "heraclesWidgetConfigurations", NAPI_AUTO_LENGTH,
                                     &name));
  // request is freed by finalize_request once the function is released.
  CHECK(env, napi_create_threadsafe_function(env, NULL, NULL, name, 0, 1, request,
                                             finalize_request, request, settle,
                                             &request->tsfn));
  CHECK(env, napi_unref_threadsafe_function(env, request->tsfn));
  heracles_widget_current_configurations(request, on_configurations);
  return promise;
}

NAPI_MODULE_INIT() {
  napi_property_descriptor properties[] = {
      {"reloadAllTimelines", NULL, reload_all_timelines, NULL, NULL, NULL, napi_default, NULL},
      {"currentConfigurations", NULL, current_configurations, NULL, NULL, NULL, napi_default,
       NULL},
  };
  CHECK(env, napi_define_properties(env, exports, 2, properties));
  return exports;
}
