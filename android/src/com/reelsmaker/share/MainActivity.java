package com.reelsmaker.share;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.ArrayList;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOME = "https://reels-maker-wheat.vercel.app/index.html";
    private static final int PICK_IMAGE = 101, SAVE_VIDEO = 102;
    private static final int MAX_IMAGE = 15 * 1024 * 1024, MAX_VIDEO = 30 * 1024 * 1024;
    private WebView web;
    private boolean ready = false;
    private JSONObject pendingShare;
    private ValueCallback<Uri[]> imageCallback;
    private byte[] pendingVideo;
    private boolean encodingVideo;

    private boolean trusted(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        return "https".equals(u.getScheme()) && "reels-maker-wheat.vercel.app".equals(u.getHost()) &&
            ("/index.html".equals(u.getPath()) || "/".equals(u.getPath()));
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        web.addJavascriptInterface(new SaveBridge(), "AndroidReels");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                if (trusted(request.getUrl().toString())) return false;
                if (request.hasGesture() && "https".equals(request.getUrl().getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (Exception ignored) {}
                }
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap favicon) { ready = false; }
            @Override public void onPageFinished(WebView v, String url) { ready = trusted(url); deliver(); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (imageCallback != null) imageCallback.onReceiveValue(null);
                imageCallback = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                try { startActivityForResult(pick, PICK_IMAGE); }
                catch (Exception e) { imageCallback.onReceiveValue(null); imageCallback = null; }
                return true;
            }
        });
        receive(getIntent());
        web.loadUrl(HOME);
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent); receive(intent);
    }
    private void receive(Intent i) {
        if (i == null || !(Intent.ACTION_SEND.equals(i.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(i.getAction()))) return;
        final CharSequence body = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        final String subject = i.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = body == null ? "" : body.toString();
        if (subject != null && !subject.isEmpty() && !text.contains(subject)) text = subject + "\n" + text;
        final String payload = text.length() > 20000 ? text.substring(0, 20000) : text;
        Uri image = null;
        if (i.getType() != null && i.getType().startsWith("image/")) {
            try {
                if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
                    ArrayList<Uri> list = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if (list != null && !list.isEmpty()) image = list.get(0);
                } else image = i.getParcelableExtra(Intent.EXTRA_STREAM);
                if (image == null && i.getClipData() != null && i.getClipData().getItemCount() > 0) image = i.getClipData().getItemAt(0).getUri();
            } catch (Exception ignored) {}
        }
        final Uri shared = image;
        new Thread(() -> {
            try {
                JSONObject data = new JSONObject(); data.put("text",payload);
                if (shared != null && "content".equals(shared.getScheme())) {
                    try { data.put("image",readImage(shared)); }
                    catch (Exception ex) { runOnUiThread(() -> Toast.makeText(this,"تعذّر استيراد الصورة. يمكنك رفعها يدويًا.",Toast.LENGTH_LONG).show()); }
                }
                runOnUiThread(() -> { pendingShare = data; deliver(); });
            } catch (Exception ex) { runOnUiThread(() -> Toast.makeText(this,"تعذّر استلام المشاركة",Toast.LENGTH_LONG).show()); }
        }).start();
    }
    private String readImage(Uri uri) throws IOException {
        byte[] bytes;
        try (InputStream input = getContentResolver().openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("No stream");
            byte[] block = new byte[16384]; int n, count=0;
            while ((n=input.read(block)) != -1) { count+=n; if(count>MAX_IMAGE) throw new IOException("Image too large"); output.write(block,0,n); }
            bytes = output.toByteArray();
        }
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
        if(bounds.outWidth<=0||bounds.outHeight<=0)throw new IOException("Invalid image");
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=1;
        while(Math.max(bounds.outWidth,bounds.outHeight)/opts.inSampleSize>1800) opts.inSampleSize*=2;
        Bitmap bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);if(bitmap==null)throw new IOException("Invalid image");
        ByteArrayOutputStream out=new ByteArrayOutputStream();bitmap.compress(Bitmap.CompressFormat.PNG,100,out);bitmap.recycle();
        return "data:image/png;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
    }
    private void deliver() {
        if (!ready || pendingShare == null || !trusted(web.getUrl())) return;
        JSONObject shared=pendingShare;pendingShare=null;
        String code="(function(){if(typeof window.receiveNativeShare!=='function')return false;window.receiveNativeShare("+shared.toString()+");return true;})()";
        web.evaluateJavascript(code, result -> {
            if (!"true".equals(result)) { pendingShare=shared; web.postDelayed(this::deliver,500); }
        });
    }
    private final class SaveBridge {
        @JavascriptInterface public void renderPoster(String base64) {
            if(base64==null||base64.length()>MAX_IMAGE*4L/3+8)return;
            runOnUiThread(()->{
                if (!trusted(web.getUrl()) || encodingVideo) return;
                encodingVideo=true;
                new Thread(()->{
                    File output=null;Bitmap bmp=null;
                    try {
                        byte[] bytes=Base64.decode(base64,Base64.DEFAULT);
                        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                        if(opts.outWidth<=0||opts.outHeight<=0||opts.outWidth>2000||opts.outHeight>3000)throw new IOException("Invalid poster");
                        bmp=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                        if(bmp==null)throw new IOException("Invalid poster");
                        output=File.createTempFile("reels-poster-", ".mp4",getCacheDir());
                        PosterVideo.encode(bmp,output);
                        if(output.length()<500||output.length()>MAX_VIDEO)throw new IOException("Invalid video");
                        byte[] video;
                        try(InputStream in=new FileInputStream(output);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                            byte[] block=new byte[16384];int n;while((n=in.read(block))!=-1)out.write(block,0,n);video=out.toByteArray();
                        }
                        JSONObject result=new JSONObject();result.put("data",Base64.encodeToString(video,Base64.NO_WRAP));
                        finishRender(result);
                    }catch(Exception ex){
                        JSONObject result=new JSONObject();try{result.put("error","تعذّر إنشاء MP4 بترميز Android.");}catch(Exception ignored){}
                        finishRender(result);
                    }finally{if(bmp!=null)bmp.recycle();if(output!=null)output.delete();}
                }).start();
            });
        }
        private void finishRender(JSONObject result){
            runOnUiThread(()->{encodingVideo=false;if(trusted(web.getUrl()))web.evaluateJavascript("window.receiveNativeRender?.("+result.toString()+")",null);});
        }

        @JavascriptInterface public void saveVideo(String data,String name,String mime) {
            if (data==null||data.length()>MAX_VIDEO*4L/3+8||!("video/mp4".equals(mime)||"video/webm".equals(mime))) return;
            byte[] decoded;
            try { decoded=Base64.decode(data,Base64.DEFAULT); } catch (IllegalArgumentException e) { return; }
            if(decoded.length<500||decoded.length>MAX_VIDEO)return;
            final String suffix="video/mp4".equals(mime)?".mp4":".webm";
            final String safe="reels_"+System.currentTimeMillis()+suffix;
            runOnUiThread(() -> {
                if (!trusted(web.getUrl()) || pendingVideo!=null) return;
                pendingVideo=decoded;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                save.addCategory(Intent.CATEGORY_OPENABLE);save.setType(mime);save.putExtra(Intent.EXTRA_TITLE,safe);
                try { startActivityForResult(save,SAVE_VIDEO); }
                catch(Exception e){pendingVideo=null;Toast.makeText(MainActivity.this,"تعذّر فتح حفظ الفيديو",Toast.LENGTH_LONG).show();}
            });
        }
    }
    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        if(req==PICK_IMAGE && imageCallback!=null){
            ValueCallback<Uri[]> cb=imageCallback;imageCallback=null;
            cb.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);
        } else if (req==SAVE_VIDEO) {
            final byte[] video=pendingVideo;pendingVideo=null;
            final Uri target=data==null?null:data.getData();
            if(result!=RESULT_OK||target==null||video==null)return;
            new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(target)){
                    if(out==null)throw new IOException("No stream");
                    out.write(video);out.flush();
                    runOnUiThread(()->Toast.makeText(this,"تم حفظ الفيديو",Toast.LENGTH_SHORT).show());
                }catch(Exception e){runOnUiThread(()->Toast.makeText(this,"تعذّر حفظ الفيديو",Toast.LENGTH_LONG).show());}
            }).start();
        }
    }
    @Override public void onBackPressed(){ if(web.canGoBack())web.goBack();else super.onBackPressed(); }
    @Override protected void onDestroy(){if(web!=null){web.removeJavascriptInterface("AndroidReels");web.destroy();}super.onDestroy();}
}
