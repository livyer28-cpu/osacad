/* JNI wrapper (own code). */
#include <jni.h>
#include "osadwg.h"
static int run(JNIEnv *env, jstring a, jstring b, jstring m, int (*fn)(const char *, const char *, const char *)) {
  const char *pa = (*env)->GetStringUTFChars(env, a, NULL), *pb = (*env)->GetStringUTFChars(env, b, NULL), *pm = (*env)->GetStringUTFChars(env, m, NULL);
  int e = fn(pa, pb, pm); (*env)->ReleaseStringUTFChars(env, a, pa); (*env)->ReleaseStringUTFChars(env, b, pb); (*env)->ReleaseStringUTFChars(env, m, pm); return e; }
JNIEXPORT jint JNICALL Java_com_bldgen_cad_NativeDwg_dwgToDxf(JNIEnv *env, jclass c, jstring in, jstring out, jstring msgs) { return run(env, in, out, msgs, osadwg_dwg_to_dxf); }
JNIEXPORT jint JNICALL Java_com_bldgen_cad_NativeDwg_dxfToDwg(JNIEnv *env, jclass c, jstring in, jstring out, jstring msgs) { return run(env, in, out, msgs, osadwg_dxf_to_dwg); }
