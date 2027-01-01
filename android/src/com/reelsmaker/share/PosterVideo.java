package com.reelsmaker.share;

import android.graphics.Bitmap;
import android.media.*;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

final class PosterVideo {
    private static final int WIDTH=720, HEIGHT=1280, FPS=24, FRAMES=144;
    static void encode(Bitmap source,File target) throws Exception {
        Bitmap bitmap=Bitmap.createScaledBitmap(source,WIDTH,HEIGHT,true);
        int[] pixels=new int[WIDTH*HEIGHT];
        bitmap.getPixels(pixels,0,WIDTH,0,0,WIDTH,HEIGHT);
        if(bitmap!=source)bitmap.recycle();
        byte[] y=new byte[WIDTH*HEIGHT], u=new byte[WIDTH*HEIGHT/4], v=new byte[u.length];
        for(int row=0;row<HEIGHT;row++)for(int col=0;col<WIDTH;col++){
            int argb=pixels[row*WIDTH+col],r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;
            y[row*WIDTH+col]=(byte)clamp(((66*r+129*g+25*b+128)>>8)+16);
            if((row&1)==0&&(col&1)==0){
                int at=row/2*(WIDTH/2)+col/2;
                u[at]=(byte)clamp(((-38*r-74*g+112*b+128)>>8)+128);
                v[at]=(byte)clamp(((112*r-94*g-18*b+128)>>8)+128);
            }
        }
        Exception last=null;
        for(MediaCodecInfo info:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!info.isEncoder())continue;
            boolean avc=false;for(String type:info.getSupportedTypes())if("video/avc".equalsIgnoreCase(type))avc=true;
            if(!avc)continue;
            MediaCodecInfo.CodecCapabilities caps=info.getCapabilitiesForType("video/avc");
            if(!caps.getVideoCapabilities().areSizeAndRateSupported(WIDTH,HEIGHT,FPS))continue;
            for(int format:new int[]{MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar,MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar,MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible}){
                boolean supported=false;for(int f:caps.colorFormats)if(f==format)supported=true;
                if(!supported)continue;
                try{encodeWith(info.getName(),format,y,u,v,target);return;}catch(Exception e){last=e;target.delete();}
            }
        }
        throw new IOException("No compatible Android H.264 encoder",last);
    }
    private static int clamp(int val){return Math.max(0,Math.min(255,val));}
    private static void plane(Image.Plane plane,byte[] src,int w,int h) {
        ByteBuffer b=plane.getBuffer();int rowStride=plane.getRowStride(),pixelStride=plane.getPixelStride();
        if(pixelStride==1&&rowStride==w){b.position(0);b.put(src);return;}
        for(int row=0;row<h;row++)for(int col=0;col<w;col++)b.put(row*rowStride+col*pixelStride,src[row*w+col]);
    }
    private static void encodeWith(String name,int color,byte[] y,byte[] u,byte[] v,File target)throws Exception{
        MediaCodec codec=null;MediaMuxer mux=null;boolean muxStarted=false,codecStarted=false;
        try{
            MediaFormat format=MediaFormat.createVideoFormat("video/avc",WIDTH,HEIGHT);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT,color);
            format.setInteger(MediaFormat.KEY_BIT_RATE,1800000);
            format.setInteger(MediaFormat.KEY_FRAME_RATE,FPS);
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
            codec=MediaCodec.createByCodecName(name);codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();codecStarted=true;
            mux=new MediaMuxer(target.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaCodec.BufferInfo bufferInfo=new MediaCodec.BufferInfo();
            int frame=0, track=-1, sampleCount=0;
            boolean inputDone=false,outputDone=false;long deadline=System.nanoTime()+45_000_000_000L;
            while(!outputDone&&System.nanoTime()<deadline){
                if(!inputDone){
                    int index=codec.dequeueInputBuffer(5000);
                    if(index>=0){
                        if(frame>=FRAMES){codec.queueInputBuffer(index,0,0,frame*1_000_000L/FPS,MediaCodec.BUFFER_FLAG_END_OF_STREAM);inputDone=true;}
                        else{
                            ByteBuffer input=codec.getInputBuffer(index);
                            int size=y.length+u.length+v.length;
                            if(input==null)throw new IOException("No encoder input");
                            if(color==MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible){
                                Image image=codec.getInputImage(index);
                                if(image==null)throw new IOException("No YUV input image");
                                Image.Plane[] planes=image.getPlanes();plane(planes[0],y,WIDTH,HEIGHT);plane(planes[1],u,WIDTH/2,HEIGHT/2);plane(planes[2],v,WIDTH/2,HEIGHT/2);
                            }else{
                                input.clear();input.put(y);
                                if(color==MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar){input.put(u);input.put(v);}
                                else for(int i=0;i<u.length;i++){input.put(u[i]);input.put(v[i]);}
                            }
                            codec.queueInputBuffer(index,0,size,frame*1_000_000L/FPS,0);frame++;
                        }
                    }
                }
                int index=codec.dequeueOutputBuffer(bufferInfo,5000);
                if(index==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){track=mux.addTrack(codec.getOutputFormat());mux.start();muxStarted=true;}
                else if(index>=0){
                    ByteBuffer data=codec.getOutputBuffer(index);
                    if(bufferInfo.size>0&&(bufferInfo.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                        if(!muxStarted||data==null)throw new IOException("Muxer not ready");
                        data.position(bufferInfo.offset);data.limit(bufferInfo.offset+bufferInfo.size);mux.writeSampleData(track,data,bufferInfo);sampleCount++;
                    }
                    outputDone=(bufferInfo.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                    codec.releaseOutputBuffer(index,false);
                }
            }
            if(!outputDone||sampleCount<100)throw new IOException("Incomplete H.264 output");
            mux.stop();muxStarted=false;
        } finally {
            if(codec!=null){if(codecStarted)try{codec.stop();}catch(Exception ignored){}codec.release();}
            if(mux!=null){if(muxStarted)try{mux.stop();}catch(Exception ignored){}mux.release();}
        }
    }
}
