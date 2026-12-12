#!/bin/sh
python3 -c "s=open('index.src.html',encoding='utf8').read();e=open('engine.js',encoding='utf8').read();open('bldgen.html','w',encoding='utf8').write(s.replace('/*ENGINE*/',e))"
