FROM alpine:3.20
COPY volume-data.tar.gz /seed/volume-data.tar.gz
COPY entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]
