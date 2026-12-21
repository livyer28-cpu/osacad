# RC72k (Osama): R8 minify + resource shrinking for the Java layer only. The page (cad.html) is not
# minified; it is protected by the build-time hash check in MainActivity.
# The WebView bridge is called by name from JavaScript, so every @JavascriptInterface method must stay.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
# The app's own classes are small; keeping the package avoids R8 renaming something the bridge,
# the DWG service or the reflection-free glue reaches by name.
-keep class com.bldgen.cad.** { *; }
# Keep the line numbers readable in a crash report, but hide the original source file names.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
# 0.31.335: the update provider is instantiated by Android from the manifest, never by name in code that R8 can see.
-keep class com.bldgen.cad.UpdateProvider { *; }
