"""Gera o QR Code do Pix (BR Code estático) da tela Sobre.

Uso: python scripts/build_pix_qr.py   (precisa do pacote `segno`: pip install segno)

O conteúdo segue o padrão EMV do Banco Central para Pix estático, sem valor (quem paga digita
o valor): chave, nome e cidade do recebedor, identificador "***" e o CRC16 no fim.

Saída: src/assets/pix-qr.svg
"""
import os

import segno

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "src", "assets", "pix-qr.svg")

KEY = "54485496000160"          # chave Pix (CNPJ)
NAME = "LUNAR BITS TECNOLOGIA"  # nome do recebedor (até 25 caracteres, sem acento)
CITY = "BRASIL"                 # cidade do recebedor (até 15 caracteres, sem acento)


def field(tag, value):
    return f"{tag}{len(value):02d}{value}"


def crc16(data):
    """CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o BR Code."""
    crc = 0xFFFF
    for byte in data.encode():
        crc ^= byte << 8
        for _ in range(8):
            crc = (crc << 1) ^ 0x1021 if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return f"{crc:04X}"


def payload():
    account = field("00", "br.gov.bcb.pix") + field("01", KEY)
    body = (field("00", "01") + field("26", account) + field("52", "0000") + field("53", "986")
            + field("58", "BR") + field("59", NAME) + field("60", CITY) + field("62", field("05", "***"))
            + "6304")
    return body + crc16(body)


def main():
    code = payload()
    segno.make(code, error="m").save(OUT, scale=6, border=2, dark="#1f2430", light="#ffffff", xmldecl=False)
    print(code)
    print(f"salvo em {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
