FROM python@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2
RUN mkdir /ipc /storage && chown 65532:65532 /ipc /storage
COPY worker.py /worker.py
USER 65532:65532
ENTRYPOINT ["python","-I","-B","/worker.py"]
