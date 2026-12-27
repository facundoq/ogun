package com.facundoq.ogun;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "OgunSystem")
public class OgunSystemPlugin extends Plugin {
    void notifyShareAvailable() {
        notifyListeners("androidShareAvailable", new JSObject(), true);
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        Activity activity = getActivity();
        String json =
            activity instanceof MainActivity
                ? ((MainActivity) activity).consumePendingShareJson()
                : null;
        JSObject ret = new JSObject();
        if (json != null && !json.isEmpty()) {
            try {
                ret.put("payload", new JSObject(json));
            } catch (Exception ex) {
                call.reject("Failed to parse pending share payload", ex);
                return;
            }
        } else {
            ret.put("payload", JSONObject.NULL);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void setFullscreen(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).setFullscreenMode(enabled);
        }
        JSObject ret = new JSObject();
        ret.put("fullscreen", enabled);
        call.resolve(ret);
    }
}
