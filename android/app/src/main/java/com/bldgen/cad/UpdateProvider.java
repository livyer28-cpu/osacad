package com.bldgen.cad;
import android.content.ContentProvider; import android.content.ContentValues; import android.database.Cursor; import android.net.Uri; import android.os.ParcelFileDescriptor;
import java.io.File; import java.io.FileNotFoundException;
/* 0.31.335: the app's installer needs a content:// URI for the downloaded APK (a file:// URI is refused from API 24).
   androidx is not available in this offline build, so this is the smallest provider that does the job: it serves one
   file, by its exact name in the app's own cache, and nothing else - no paths from the caller, no directory walking. */
public class UpdateProvider extends ContentProvider {
  static final String NAME = "update.apk";
  public boolean onCreate() { return true; }
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (getContext() == null) throw new FileNotFoundException("no context");
    File f = new File(getContext().getCacheDir(), NAME);
    if (!f.exists()) throw new FileNotFoundException("no update file");
    return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
  }
  public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
  public String getType(Uri u) { return "application/vnd.android.package-archive"; }
  public Uri insert(Uri u, ContentValues v) { return null; }
  public int delete(Uri u, String s, String[] a) { return 0; }
  public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
